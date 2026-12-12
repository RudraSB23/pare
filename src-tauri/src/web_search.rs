use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::time::Duration;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct WebSearchResult {
    pub title: String,
    pub url: String,
    pub snippet: String,
}

pub fn decode_html_entities(input: &str) -> String {
    input
        .replace("&amp;", "&")
        .replace("&quot;", "\"")
        .replace("&#39;", "'")
        .replace("&#x27;", "'")
        .replace("&apos;", "'")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&nbsp;", " ")
}

fn strip_section_ci(html: &str, tag: &str) -> String {
    let lower = html.to_lowercase();
    let open_pat = format!("<{tag}");
    let close_pat = format!("</{tag}>");
    let mut out = String::with_capacity(html.len());
    let mut cursor = 0usize;

    while let Some(rel_start) = lower[cursor..].find(&open_pat) {
        let start = cursor + rel_start;
        out.push_str(&html[cursor..start]);
        if let Some(rel_end) = lower[start..].find(&close_pat) {
            cursor = start + rel_end + close_pat.len();
        } else {
            cursor = html.len();
            break;
        }
    }
    if cursor < html.len() {
        out.push_str(&html[cursor..]);
    }
    out
}

pub fn strip_html_tags(html: &str) -> String {
    let cleaned = strip_section_ci(html, "script");
    let cleaned = strip_section_ci(&cleaned, "style");
    let cleaned = strip_section_ci(&cleaned, "noscript");

    let mut text = String::with_capacity(cleaned.len());
    let mut in_tag = false;
    for ch in cleaned.chars() {
        match ch {
            '<' => {
                in_tag = true;
                text.push(' ');
            }
            '>' => {
                in_tag = false;
            }
            _ if !in_tag => text.push(ch),
            _ => {}
        }
    }

    let decoded = decode_html_entities(&text);
    decoded.split_whitespace().collect::<Vec<_>>().join(" ")
}

pub fn unwrap_ddg_url(raw_href: &str) -> String {
    let decoded = decode_html_entities(raw_href.trim());
    let normalized = if decoded.starts_with("//") {
        format!("https:{decoded}")
    } else if decoded.starts_with('/') {
        format!("https://duckduckgo.com{decoded}")
    } else {
        decoded.clone()
    };

    if let Ok(parsed) = reqwest::Url::parse(&normalized) {
        for (k, v) in parsed.query_pairs() {
            if k == "uddg" && (v.starts_with("http://") || v.starts_with("https://")) {
                return v.into_owned();
            }
        }
    }
    normalized
}

pub fn parse_duckduckgo_html(html: &str, max_results: usize) -> Vec<WebSearchResult> {
    let mut results = Vec::new();
    let mut cursor = 0usize;

    while results.len() < max_results {
        let Some(rel_pos) = html[cursor..].find("result__a") else {
            break;
        };
        let marker_pos = cursor + rel_pos;

        // Walk back to the opening `<a ` tag
        let tag_start = html[..marker_pos].rfind("<a").unwrap_or(marker_pos);
        let Some(rel_tag_end) = html[tag_start..].find('>') else {
            break;
        };
        let open_tag = &html[tag_start..tag_start + rel_tag_end];
        let href = extract_attr(open_tag, "href").unwrap_or_default();

        let title_start = tag_start + rel_tag_end + 1;
        let Some(rel_close_a) = html[title_start..].find("</a>") else {
            cursor = title_start;
            continue;
        };
        let raw_title = &html[title_start..title_start + rel_close_a];
        let title = strip_html_tags(raw_title);

        let after_title = title_start + rel_close_a + 4;
        // Look ahead up to 1600 bytes for a matching result__snippet
        let lookahead_end = (after_title + 1600).min(html.len());
        let window = &html[after_title..lookahead_end];
        let snippet = if let Some(sn_marker) = window.find("result__snippet") {
            if let Some(sn_gt) = window[sn_marker..].find('>') {
                let sn_start = sn_marker + sn_gt + 1;
                let sn_end = window[sn_start..]
                    .find("</a>")
                    .or_else(|| window[sn_start..].find("</div>"))
                    .or_else(|| window[sn_start..].find("</span>"))
                    .map(|e| sn_start + e)
                    .unwrap_or(window.len());
                strip_html_tags(&window[sn_start..sn_end])
            } else {
                String::new()
            }
        } else {
            String::new()
        };

        let url = unwrap_ddg_url(&href);
        if !title.is_empty() && (url.starts_with("http://") || url.starts_with("https://")) {
            results.push(WebSearchResult {
                title,
                url,
                snippet,
            });
        }

        cursor = after_title;
    }

    results
}

fn extract_attr(tag: &str, attr_name: &str) -> Option<String> {
    let double_pat = format!("{attr_name}=\"");
    if let Some(idx) = tag.find(&double_pat) {
        let start = idx + double_pat.len();
        if let Some(end) = tag[start..].find('"') {
            return Some(tag[start..start + end].to_string());
        }
    }
    let single_pat = format!("{attr_name}='");
    if let Some(idx) = tag.find(&single_pat) {
        let start = idx + single_pat.len();
        if let Some(end) = tag[start..].find('\'') {
            return Some(tag[start..start + end].to_string());
        }
    }
    None
}

async fn search_wikipedia_fallback(
    client: &reqwest::Client,
    query: &str,
) -> Result<Vec<WebSearchResult>, String> {
    let mut url = reqwest::Url::parse("https://en.wikipedia.org/w/api.php")
        .map_err(|e| e.to_string())?;
    {
        let mut pairs = url.query_pairs_mut();
        pairs.append_pair("action", "query");
        pairs.append_pair("list", "search");
        pairs.append_pair("srsearch", query);
        pairs.append_pair("format", "json");
        pairs.append_pair("srlimit", "5");
    }

    let resp = client
        .get(url)
        .timeout(Duration::from_secs(8))
        .header("User-Agent", "PARE-Desktop/1.0")
        .send()
        .await
        .map_err(|e| format!("Wikipedia fallback failed: {e}"))?;

    if !resp.status().is_success() {
        return Err(format!("Wikipedia returned {}", resp.status()));
    }

    let val: Value = resp.json().await.map_err(|e| e.to_string())?;
    let mut out = Vec::new();
    if let Some(arr) = val
        .get("query")
        .and_then(|q| q.get("search"))
        .and_then(|s| s.as_array())
    {
        for item in arr.iter().take(5) {
            let title = item
                .get("title")
                .and_then(|t| t.as_str())
                .unwrap_or("")
                .to_string();
            let raw_snip = item.get("snippet").and_then(|s| s.as_str()).unwrap_or("");
            let snippet = strip_html_tags(raw_snip);
            if !title.is_empty() {
                let page_url = format!(
                    "https://en.wikipedia.org/wiki/{}",
                    title.replace(' ', "_")
                );
                out.push(WebSearchResult {
                    title,
                    url: page_url,
                    snippet,
                });
            }
        }
    }
    Ok(out)
}

pub async fn search_web(
    client: &reqwest::Client,
    query: &str,
) -> Result<Vec<WebSearchResult>, String> {
    let trimmed = query.trim();
    if trimmed.is_empty() {
        return Ok(Vec::new());
    }

    let mut url = reqwest::Url::parse("https://html.duckduckgo.com/html/")
        .map_err(|e| e.to_string())?;
    url.query_pairs_mut().append_pair("q", trimmed);

    let ddg_res = client
        .get(url)
        .timeout(Duration::from_secs(8))
        .header(
            "User-Agent",
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
        )
        .header("Accept-Language", "en-US,en;q=0.9")
        .send()
        .await;

    if let Ok(resp) = ddg_res {
        if resp.status().is_success() {
            if let Ok(html) = resp.text().await {
                let parsed = parse_duckduckgo_html(&html, 5);
                if !parsed.is_empty() {
                    return Ok(parsed);
                }
            }
        }
    }

    search_wikipedia_fallback(client, trimmed).await
}

pub async fn fetch_webpage_text(
    client: &reqwest::Client,
    raw_url: &str,
) -> Result<String, String> {
    let trimmed = raw_url.trim();
    if !(trimmed.starts_with("http://") || trimmed.starts_with("https://")) {
        return Err("Only http:// and https:// URLs are supported".to_string());
    }

    let resp = client
        .get(trimmed)
        .timeout(Duration::from_secs(8))
        .header(
            "User-Agent",
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
        )
        .send()
        .await
        .map_err(|e| format!("Failed reading webpage: {e}"))?;

    if !resp.status().is_success() {
        return Err(format!("Webpage returned HTTP {}", resp.status()));
    }

    let bytes = resp.bytes().await.map_err(|e| e.to_string())?;
    let capped = &bytes[..bytes.len().min(256 * 1024)];
    let html = String::from_utf8_lossy(capped);
    let clean = strip_html_tags(&html);
    let truncated: String = clean.chars().take(3500).collect();
    Ok(truncated)
}

pub fn extract_first_url(text: &str) -> Option<String> {
    for token in text.split_whitespace() {
        let cleaned = token.trim_matches(|c: char| {
            matches!(c, '(' | ')' | '[' | ']' | '<' | '>' | '"' | '\'' | ',' | ';')
        });
        if cleaned.starts_with("https://") || cleaned.starts_with("http://") {
            return Some(cleaned.trim_end_matches('.').to_string());
        }
    }
    None
}

pub fn should_auto_search(query: &str) -> bool {
    let trimmed = query.trim();
    if trimmed.is_empty() || extract_first_url(trimmed).is_some() {
        return extract_first_url(trimmed).is_some();
    }

    let lower = trimmed.to_lowercase();
    let signals = [
        "search ",
        "look up",
        "lookup ",
        "google ",
        "find online",
        "check online",
        "latest ",
        "recent ",
        "today",
        "yesterday",
        "this week",
        "this month",
        "right now",
        "current ",
        "currently ",
        "news",
        "weather",
        "forecast",
        "stock price",
        "price of",
        "exchange rate",
        "score",
        "who won",
        "release date",
        "live ",
        "2025",
        "2026",
        "2027",
    ];
    signals.iter().any(|s| lower.contains(s))
}

pub fn parse_tool_call(text: &str) -> Option<(String, String)> {
    let marker = "[[TOOL:";
    let start = text.find(marker)?;
    let rest = &text[start + marker.len()..];
    let end = rest.find("]]")?;
    let inner = &rest[..end];
    let (tool_name, arg) = inner.split_once('|')?;
    let name = tool_name.trim().to_string();
    let val = arg.trim().to_string();
    if (name == "web_search" || name == "fetch_url") && !val.is_empty() {
        Some((name, val))
    } else {
        None
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_duckduckgo_results_and_unwraps_uddg() {
        let sample = r##"
        <div class="result results_links">
          <h2 class="result__title">
            <a class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Frust-lang.org%2F&amp;rut=123">Rust &amp; Safety</a>
          </h2>
          <a class="result__snippet" href="#">Systems programming <b>language</b> for speed.</a>
        </div>
        <div class="result">
          <h2 class="result__title">
            <a class="result__a" href="https://tauri.app/">Tauri Apps</a>
          </h2>
          <div class="result__snippet">Build smaller desktop apps.</div>
        </div>
        "##;

        let parsed = parse_duckduckgo_html(sample, 5);
        assert_eq!(parsed.len(), 2);
        assert_eq!(parsed[0].title, "Rust & Safety");
        assert_eq!(parsed[0].url, "https://rust-lang.org/");
        assert_eq!(parsed[0].snippet, "Systems programming language for speed.");
        assert_eq!(parsed[1].title, "Tauri Apps");
        assert_eq!(parsed[1].url, "https://tauri.app/");
    }

    #[test]
    fn strips_scripts_styles_and_tags() {
        let html = "<html><head><style>body{color:red}</style><script>alert(1)</script></head><body><h1>Hello &amp; Welcome</h1><p>World</p></body></html>";
        assert_eq!(strip_html_tags(html), "Hello & Welcome World");
    }

    #[test]
    fn extracts_url_and_parses_tool_calls() {
        assert_eq!(
            extract_first_url("please summarize https://example.com/docs?a=1."),
            Some("https://example.com/docs?a=1".to_string())
        );
        assert_eq!(
            parse_tool_call("Let me check [[TOOL:web_search|latest llama.cpp release]]"),
            Some(("web_search".to_string(), "latest llama.cpp release".to_string()))
        );
        assert_eq!(
            parse_tool_call("[[TOOL:fetch_url|https://tauri.app]]"),
            Some(("fetch_url".to_string(), "https://tauri.app".to_string()))
        );
        assert_eq!(parse_tool_call("no tool here"), None);
    }

    #[test]
    fn detects_when_auto_web_search_is_appropriate() {
        assert!(!should_auto_search("hey"));
        assert!(!should_auto_search("write a rust loop"));
        assert!(!should_auto_search("explain photosynthesis simply"));
        assert!(should_auto_search("latest news about SpaceX"));
        assert!(should_auto_search("search weather in Tokyo"));
        assert!(should_auto_search("check https://tauri.app"));
    }
}
