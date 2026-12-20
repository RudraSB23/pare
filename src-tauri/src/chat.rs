use crate::db::{ChatMessage, Database};
use crate::web_search::{
    extract_first_url, fetch_webpage_text, parse_tool_call, search_web, should_auto_search,
    WebSearchResult,
};
use chrono::Utc;
use futures_util::StreamExt;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::Instant;
use tauri::ipc::Channel;
use tokio::sync::Mutex;
use uuid::Uuid;

#[derive(Debug, Clone, Deserialize)]
pub struct EphemeralTurn {
    pub role: String,
    pub content: String,
    pub images: Vec<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(tag = "event", content = "data")]
pub enum ChatStreamEvent {
    Token { text: String },
    Reasoning { text: String },
    ToolStatus { label: String, query: String },
    Sources { sources: Vec<WebSearchResult> },
    Stats { tokens_per_sec: f64, completion_tokens: u32 },
    Done { message: ChatMessage },
    Error { message: String },
}

fn default_reasoning() -> String {
    "low".to_string()
}

#[derive(Debug, Clone, Deserialize)]
pub struct ChatGenParams {
    pub temperature: f64,
    pub top_p: f64,
    pub max_tokens: u32,
    pub system_prompt: String,
    #[serde(default)]
    pub web_search: bool,
    #[serde(default = "default_reasoning")]
    pub reasoning_effort: String,
}

pub struct ChatController {
    abort_flag: Mutex<Option<Arc<AtomicBool>>>,
    client: reqwest::Client,
}

impl ChatController {
    pub fn new() -> Self {
        Self {
            abort_flag: Mutex::new(None),
            client: reqwest::Client::new(),
        }
    }

    pub async fn stop(&self) {
        if let Some(flag) = self.abort_flag.lock().await.as_ref() {
            flag.store(true, Ordering::SeqCst);
        }
    }
}

fn build_api_messages(system_prompt: &str, turns: &[EphemeralTurn]) -> Vec<Value> {
    let mut api_messages: Vec<Value> = Vec::new();
    if !system_prompt.trim().is_empty() {
        api_messages.push(json!({
            "role": "system",
            "content": system_prompt
        }));
    }

    for turn in turns {
        if turn.role == "user" && !turn.images.is_empty() {
            let mut parts: Vec<Value> = Vec::new();
            if !turn.content.trim().is_empty() {
                parts.push(json!({ "type": "text", "text": turn.content }));
            }
            for img_url in &turn.images {
                parts.push(json!({
                    "type": "image_url",
                    "image_url": { "url": img_url }
                }));
            }
            api_messages.push(json!({
                "role": "user",
                "content": parts
            }));
        } else {
            api_messages.push(json!({
                "role": turn.role,
                "content": turn.content
            }));
        }
    }
    api_messages
}

async fn stream_once(
    controller: &ChatController,
    port: u16,
    system_prompt: &str,
    turns: &[EphemeralTurn],
    params: &ChatGenParams,
    channel: &Channel<ChatStreamEvent>,
    cancel_flag: &Arc<AtomicBool>,
    allow_tool_prefix_suppression: bool,
) -> Result<(String, String, f64, u32), String> {
    let api_messages = build_api_messages(system_prompt, turns);
    let (budget, effort, enable_thinking) = match params.reasoning_effort.as_str() {
        "none" => (0i64, "none", false),
        "high" => (2048i64, "high", true),
        "max" => (-1i64, "high", true),
        _ => (512i64, "low", true),
    };

    let payload = json!({
        "messages": api_messages,
        "stream": true,
        "temperature": params.temperature,
        "top_p": params.top_p,
        "max_tokens": params.max_tokens,
        "reasoning_budget": budget,
        "reasoning_effort": effort,
        "chat_template_kwargs": { "enable_thinking": enable_thinking },
        "stream_options": { "include_usage": true }
    });

    let url = format!("http://127.0.0.1:{port}/v1/chat/completions");
    let resp = controller
        .client
        .post(&url)
        .json(&payload)
        .send()
        .await
        .map_err(|e| format!("Failed connecting to llama-server: {e}"))?;

    if !resp.status().is_success() {
        let status = resp.status();
        let body = resp.text().await.unwrap_or_default();
        let err = format!("llama-server returned {status}: {body}");
        let _ = channel.send(ChatStreamEvent::Error { message: err.clone() });
        return Err(err);
    }

    let mut stream = resp.bytes_stream();
    let mut buffer = String::new();
    let mut full_content = String::new();
    let mut full_reasoning = String::new();
    let mut chunk_tokens: u32 = 0;
    let mut server_tps: Option<f64> = None;
    let mut server_completion_tokens: Option<u32> = None;
    let mut first_token_at: Option<Instant> = None;
    let started_at = Instant::now();
    let mut prefix_buf = String::new();
    let mut prefix_decided = !allow_tool_prefix_suppression;
    let mut suppress_tokens = false;

    'outer: while let Some(chunk_res) = stream.next().await {
        if cancel_flag.load(Ordering::SeqCst) {
            break;
        }
        let bytes = match chunk_res {
            Ok(b) => b,
            Err(e) => {
                let err = format!("Stream interrupted: {e}");
                let _ = channel.send(ChatStreamEvent::Error { message: err.clone() });
                return Err(err);
            }
        };
        buffer.push_str(&String::from_utf8_lossy(&bytes));

        while let Some(pos) = buffer.find('\n') {
            let line = buffer[..pos].trim().to_string();
            buffer.drain(..=pos);

            if line.is_empty() || !line.starts_with("data:") {
                continue;
            }
            let data = line.trim_start_matches("data:").trim();
            if data == "[DONE]" {
                break 'outer;
            }

            let Ok(v) = serde_json::from_str::<Value>(data) else {
                continue;
            };

            if let Some(timings) = v.get("timings") {
                if let Some(tps) = timings.get("predicted_per_second").and_then(|x| x.as_f64()) {
                    server_tps = Some(tps);
                }
                if let Some(n) = timings.get("predicted_n").and_then(|x| x.as_u64()) {
                    server_completion_tokens = Some(n as u32);
                }
            }

            if let Some(usage) = v.get("usage") {
                if let Some(n) = usage.get("completion_tokens").and_then(|x| x.as_u64()) {
                    server_completion_tokens = Some(n as u32);
                }
            }

            if let Some(choices) = v.get("choices").and_then(|c| c.as_array()) {
                if let Some(first) = choices.first() {
                    if let Some(delta) = first.get("delta") {
                        if let Some(r) = delta.get("reasoning_content").and_then(|x| x.as_str()) {
                            if !r.is_empty() {
                                if first_token_at.is_none() {
                                    first_token_at = Some(Instant::now());
                                }
                                chunk_tokens += 1;
                                full_reasoning.push_str(r);
                                let _ = channel.send(ChatStreamEvent::Reasoning {
                                    text: r.to_string(),
                                });
                            }
                        }
                        if let Some(c) = delta.get("content").and_then(|x| x.as_str()) {
                            if !c.is_empty() {
                                if first_token_at.is_none() {
                                    first_token_at = Some(Instant::now());
                                }
                                chunk_tokens += 1;
                                full_content.push_str(c);
                                if !prefix_decided {
                                    prefix_buf.push_str(c);
                                    let trimmed_start = prefix_buf.trim_start();
                                    if trimmed_start.starts_with("[[TOOL:") {
                                        prefix_decided = true;
                                        suppress_tokens = true;
                                    } else if trimmed_start.is_empty() || "[[TOOL:".starts_with(trimmed_start) {
                                        // Wait for more characters to decide if this is a tool tag
                                    } else {
                                        prefix_decided = true;
                                        let _ = channel.send(ChatStreamEvent::Token {
                                            text: std::mem::take(&mut prefix_buf),
                                        });
                                    }
                                } else if !suppress_tokens {
                                    let _ = channel.send(ChatStreamEvent::Token {
                                        text: c.to_string(),
                                    });
                                }
                            }
                        }
                    }
                }
            }

            if chunk_tokens > 0 && chunk_tokens % 5 == 0 {
                let elapsed = first_token_at
                    .unwrap_or(started_at)
                    .elapsed()
                    .as_secs_f64()
                    .max(0.05);
                let live_tps = server_tps.unwrap_or(chunk_tokens as f64 / elapsed);
                let _ = channel.send(ChatStreamEvent::Stats {
                    tokens_per_sec: (live_tps * 10.0).round() / 10.0,
                    completion_tokens: server_completion_tokens.unwrap_or(chunk_tokens),
                });
            }
        }
    }

    if !prefix_decided && !prefix_buf.is_empty() && !suppress_tokens {
        let _ = channel.send(ChatStreamEvent::Token { text: prefix_buf });
    }

    let elapsed = first_token_at
        .unwrap_or(started_at)
        .elapsed()
        .as_secs_f64()
        .max(0.05);
    let final_tokens = server_completion_tokens.unwrap_or(chunk_tokens);
    let final_tps = server_tps.unwrap_or_else(|| {
        if final_tokens > 0 {
            final_tokens as f64 / elapsed
        } else {
            0.0
        }
    });
    let rounded_tps = (final_tps * 10.0).round() / 10.0;

    Ok((full_content, full_reasoning, rounded_tps, final_tokens))
}

fn format_sources_context(results: &[WebSearchResult], today: &str) -> String {
    let mut out = format!(
        "Today's date is {today}. Live web results for the user's request:\n\n"
    );
    for (idx, r) in results.iter().enumerate() {
        out.push_str(&format!(
            "[{}] {}\nURL: {}\nSummary: {}\n\n",
            idx + 1,
            r.title,
            r.url,
            r.snippet
        ));
    }
    out.push_str(
        "Use these sources to answer accurately and cite [1], [2], etc. \
If you truly need another search or to read a specific page before answering, reply ONLY with `[[TOOL:web_search|your query]]` or `[[TOOL:fetch_url|https://...]]`.",
    );
    out
}

async fn stream_turns_inner(
    controller: &ChatController,
    port: u16,
    turns: &[EphemeralTurn],
    params: &ChatGenParams,
    channel: &Channel<ChatStreamEvent>,
) -> Result<(String, String, f64, u32, Vec<WebSearchResult>), String> {
    let cancel_flag = Arc::new(AtomicBool::new(false));
    {
        let mut guard = controller.abort_flag.lock().await;
        if let Some(prev) = guard.take() {
            prev.store(true, Ordering::SeqCst);
        }
        *guard = Some(cancel_flag.clone());
    }

    let mut effective_system = params.system_prompt.clone();
    let mut working_turns = turns.to_vec();
    let mut collected_sources: Vec<WebSearchResult> = Vec::new();
    let today = Utc::now().format("%Y-%m-%d").to_string();

    if params.web_search {
        effective_system.push_str(&format!(
            "\n\nToday's date is {today}. You have live web tools: `[[TOOL:web_search|query]]` and `[[TOOL:fetch_url|https://...]]`. \
Only use a tool if you genuinely need live, recent, or verified web facts or need to read a link (never use a tool for casual greetings, math, coding help, or general knowledge you already know). \
When calling a tool, reply ONLY with the single `[[TOOL:...]]` tag."
        ));

        let last_user_text = working_turns
            .iter()
            .rev()
            .find(|t| t.role == "user")
            .map(|t| t.content.clone())
            .unwrap_or_default();

        // Strip <<<FILE:...>>> blocks from search query so we search the actual question
        let clean_query: String = last_user_text
            .split("<<<END_FILE>>>")
            .last()
            .unwrap_or(&last_user_text)
            .trim()
            .chars()
            .take(240)
            .collect();

        if let Some(target_url) = extract_first_url(&last_user_text) {
            let _ = channel.send(ChatStreamEvent::ToolStatus {
                label: "Reading webpage...".to_string(),
                query: target_url.clone(),
            });
            match fetch_webpage_text(&controller.client, &target_url).await {
                Ok(page_text) if !page_text.is_empty() => {
                    let src = WebSearchResult {
                        title: target_url.clone(),
                        url: target_url.clone(),
                        snippet: page_text.chars().take(240).collect(),
                    };
                    collected_sources.push(src);
                    let _ = channel.send(ChatStreamEvent::Sources {
                        sources: collected_sources.clone(),
                    });
                    effective_system.push_str(&format!(
                        "\n\nContent fetched from {target_url}:\n{page_text}\n\nCite {target_url} when referencing this page."
                    ));
                }
                _ => {
                    let _ = channel.send(ChatStreamEvent::ToolStatus {
                        label: "Couldn't reach page: answering directly".to_string(),
                        query: String::new(),
                    });
                }
            }
        } else if should_auto_search(&clean_query) {
            let _ = channel.send(ChatStreamEvent::ToolStatus {
                label: "Searching the web...".to_string(),
                query: clean_query.clone(),
            });
            match search_web(&controller.client, &clean_query).await {
                Ok(results) if !results.is_empty() => {
                    collected_sources = results;
                    let _ = channel.send(ChatStreamEvent::Sources {
                        sources: collected_sources.clone(),
                    });
                    effective_system.push_str("\n\n");
                    effective_system.push_str(&format_sources_context(&collected_sources, &today));
                }
                Ok(_) => {
                    let _ = channel.send(ChatStreamEvent::ToolStatus {
                        label: "No live results: answering directly".to_string(),
                        query: String::new(),
                    });
                }
                Err(_) => {
                    let _ = channel.send(ChatStreamEvent::ToolStatus {
                        label: "Offline: answering without web search".to_string(),
                        query: String::new(),
                    });
                }
            }
        }
    }

    let (mut full_content, mut full_reasoning, mut rounded_tps, mut final_tokens) = stream_once(
        controller,
        port,
        &effective_system,
        &working_turns,
        params,
        channel,
        &cancel_flag,
        params.web_search,
    )
    .await?;

    // Optional 1-round follow-up tool execution if the model emitted [[TOOL:...]]
    if params.web_search && !cancel_flag.load(Ordering::SeqCst) {
        if let Some((tool_name, tool_arg)) = parse_tool_call(&full_content) {
            let tool_output = if tool_name == "fetch_url" {
                let _ = channel.send(ChatStreamEvent::ToolStatus {
                    label: "Reading webpage...".to_string(),
                    query: tool_arg.clone(),
                });
                match fetch_webpage_text(&controller.client, &tool_arg).await {
                    Ok(txt) => {
                        collected_sources.push(WebSearchResult {
                            title: tool_arg.clone(),
                            url: tool_arg.clone(),
                            snippet: txt.chars().take(200).collect(),
                        });
                        let _ = channel.send(ChatStreamEvent::Sources {
                            sources: collected_sources.clone(),
                        });
                        format!("Fetched content from {tool_arg}:\n{txt}")
                    }
                    Err(e) => format!("Failed to fetch {tool_arg}: {e}"),
                }
            } else {
                let _ = channel.send(ChatStreamEvent::ToolStatus {
                    label: "Searching the web...".to_string(),
                    query: tool_arg.clone(),
                });
                match search_web(&controller.client, &tool_arg).await {
                    Ok(res) if !res.is_empty() => {
                        for item in &res {
                            if !collected_sources.iter().any(|s| s.url == item.url) {
                                collected_sources.push(item.clone());
                            }
                        }
                        let _ = channel.send(ChatStreamEvent::Sources {
                            sources: collected_sources.clone(),
                        });
                        format_sources_context(&res, &today)
                    }
                    _ => "No additional results found.".to_string(),
                }
            };

            working_turns.push(EphemeralTurn {
                role: "assistant".to_string(),
                content: full_content,
                images: Vec::new(),
            });
            working_turns.push(EphemeralTurn {
                role: "user".to_string(),
                content: format!(
                    "Tool result:\n{tool_output}\n\nNow write the complete final answer for the user without calling more tools."
                ),
                images: Vec::new(),
            });

            (full_content, full_reasoning, rounded_tps, final_tokens) = stream_once(
                controller,
                port,
                &effective_system,
                &working_turns,
                params,
                channel,
                &cancel_flag,
                false,
            )
            .await?;
        }
    }

    Ok((full_content, full_reasoning, rounded_tps, final_tokens, collected_sources))
}

pub async fn stream_chat_completion(
    controller: &ChatController,
    db: &Database,
    port: u16,
    conversation_id: &str,
    user_text: &str,
    images: Vec<String>,
    params: ChatGenParams,
    channel: Channel<ChatStreamEvent>,
) -> Result<ChatMessage, String> {
    let existing_msgs = db.get_messages(conversation_id)?;
    if existing_msgs.is_empty() && !user_text.trim().is_empty() {
        let auto_title: String = user_text
            .trim()
            .lines()
            .next()
            .unwrap_or("New Session")
            .chars()
            .take(44)
            .collect();
        let _ = db.update_conversation_meta(
            conversation_id,
            Some(&auto_title),
            Some(&params.system_prompt),
            None,
        );
    } else {
        let _ = db.update_conversation_meta(
            conversation_id,
            None,
            Some(&params.system_prompt),
            None,
        );
    }

    db.add_message(
        conversation_id,
        "user",
        user_text,
        None,
        &images,
        None,
        None,
        &[],
    )?;

    let history = db.get_messages(conversation_id)?;
    let turns: Vec<EphemeralTurn> = history
        .into_iter()
        .map(|m| EphemeralTurn {
            role: m.role,
            content: m.content,
            images: m.images,
        })
        .collect();

    let (full_content, full_reasoning, rounded_tps, final_tokens, collected_sources) =
        stream_turns_inner(controller, port, &turns, &params, &channel).await?;

    let saved = db.add_message(
        conversation_id,
        "assistant",
        &full_content,
        if full_reasoning.is_empty() {
            None
        } else {
            Some(full_reasoning.as_str())
        },
        &[],
        Some(rounded_tps),
        Some(final_tokens),
        &collected_sources,
    )?;

    let _ = channel.send(ChatStreamEvent::Done {
        message: saved.clone(),
    });
    Ok(saved)
}

pub async fn stream_incognito_chat_completion(
    controller: &ChatController,
    port: u16,
    history: Vec<EphemeralTurn>,
    params: ChatGenParams,
    channel: Channel<ChatStreamEvent>,
) -> Result<ChatMessage, String> {
    let (full_content, full_reasoning, rounded_tps, final_tokens, collected_sources) =
        stream_turns_inner(controller, port, &history, &params, &channel).await?;

    let msg = ChatMessage {
        id: Uuid::new_v4().to_string(),
        conversation_id: "incognito".to_string(),
        role: "assistant".to_string(),
        content: full_content,
        reasoning: if full_reasoning.is_empty() {
            None
        } else {
            Some(full_reasoning)
        },
        images: Vec::new(),
        tokens_per_sec: Some(rounded_tps),
        completion_tokens: Some(final_tokens),
        sources: collected_sources,
        created_at: Utc::now().to_rfc3339(),
    };

    let _ = channel.send(ChatStreamEvent::Done {
        message: msg.clone(),
    });
    Ok(msg)
}
