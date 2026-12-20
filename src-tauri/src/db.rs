use crate::hardware::HardwareConfig;
use crate::updater::AppSettings;
use crate::web_search::WebSearchResult;
use chrono::Utc;
use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use std::path::Path;
use std::sync::Mutex;
use uuid::Uuid;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Conversation {
    pub id: String,
    pub title: String,
    pub model_id: Option<String>,
    pub system_prompt: String,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ChatMessage {
    pub id: String,
    pub conversation_id: String,
    pub role: String, // "user" | "assistant"
    pub content: String,
    pub reasoning: Option<String>,
    pub images: Vec<String>, // data URLs
    pub tokens_per_sec: Option<f64>,
    pub completion_tokens: Option<u32>,
    #[serde(default)]
    pub sources: Vec<WebSearchResult>,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GeneratedImageRecord {
    pub id: String,
    pub prompt: String,
    pub negative_prompt: String,
    pub model_name: String,
    pub width: u32,
    pub height: u32,
    pub steps: u32,
    pub cfg_scale: f64,
    pub seed: i64,
    pub file_path: String,
    pub data_url: Option<String>,
    pub elapsed_ms: u64,
    pub created_at: String,
}

pub struct Database {
    conn: Mutex<Connection>,
}

impl Database {
    pub fn open(path: &Path) -> Result<Self, String> {
        let conn = Connection::open(path).map_err(|e| format!("Failed opening SQLite DB: {e}"))?;
        conn.execute_batch(
            "
            PRAGMA journal_mode = WAL;
            PRAGMA foreign_keys = ON;

            CREATE TABLE IF NOT EXISTS settings (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS conversations (
                id TEXT PRIMARY KEY,
                title TEXT NOT NULL,
                model_id TEXT,
                system_prompt TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS messages (
                id TEXT PRIMARY KEY,
                conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
                role TEXT NOT NULL,
                content TEXT NOT NULL,
                reasoning TEXT,
                images_json TEXT NOT NULL DEFAULT '[]',
                tokens_per_sec REAL,
                completion_tokens INTEGER,
                sources_json TEXT NOT NULL DEFAULT '[]',
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS generated_images (
                id TEXT PRIMARY KEY,
                prompt TEXT NOT NULL,
                negative_prompt TEXT NOT NULL,
                model_name TEXT NOT NULL,
                width INTEGER NOT NULL,
                height INTEGER NOT NULL,
                steps INTEGER NOT NULL,
                cfg_scale REAL NOT NULL,
                seed INTEGER NOT NULL,
                file_path TEXT NOT NULL,
                elapsed_ms INTEGER NOT NULL,
                created_at TEXT NOT NULL
            );
            ",
        )
        .map_err(|e| format!("Failed initializing SQLite schema: {e}"))?;

        let _ = conn.execute(
            "ALTER TABLE messages ADD COLUMN sources_json TEXT NOT NULL DEFAULT '[]'",
            [],
        );

        Ok(Self {
            conn: Mutex::new(conn),
        })
    }

    pub fn load_hardware_config(&self) -> HardwareConfig {
        let guard = self.conn.lock().unwrap();
        let res: Result<String, _> = guard.query_row(
            "SELECT value FROM settings WHERE key = 'hardware_config'",
            [],
            |row| row.get(0),
        );
        match res {
            Ok(json) => serde_json::from_str(&json).unwrap_or_default(),
            Err(_) => HardwareConfig::default(),
        }
    }

    pub fn save_hardware_config(&self, cfg: &HardwareConfig) -> Result<(), String> {
        let json = serde_json::to_string(cfg).map_err(|e| e.to_string())?;
        let guard = self.conn.lock().unwrap();
        guard
            .execute(
                "INSERT INTO settings (key, value) VALUES ('hardware_config', ?1)
                 ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                params![json],
            )
            .map_err(|e| format!("Failed saving hardware config: {e}"))?;
        Ok(())
    }

    pub fn load_app_settings(&self) -> AppSettings {
        let guard = self.conn.lock().unwrap();
        let res: Result<String, _> = guard.query_row(
            "SELECT value FROM settings WHERE key = 'app_settings'",
            [],
            |row| row.get(0),
        );
        match res {
            Ok(json) => serde_json::from_str(&json).unwrap_or_default(),
            Err(_) => AppSettings::default(),
        }
    }

    pub fn save_app_settings(&self, cfg: &AppSettings) -> Result<(), String> {
        let json = serde_json::to_string(cfg).map_err(|e| e.to_string())?;
        let guard = self.conn.lock().unwrap();
        guard
            .execute(
                "INSERT INTO settings (key, value) VALUES ('app_settings', ?1)
                 ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                params![json],
            )
            .map_err(|e| format!("Failed saving app settings: {e}"))?;
        Ok(())
    }

    pub fn list_conversations(&self) -> Result<Vec<Conversation>, String> {
        let guard = self.conn.lock().unwrap();
        let mut stmt = guard
            .prepare(
                "SELECT id, title, model_id, system_prompt, created_at, updated_at
                 FROM conversations ORDER BY updated_at DESC",
            )
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map([], |row| {
                Ok(Conversation {
                    id: row.get(0)?,
                    title: row.get(1)?,
                    model_id: row.get(2)?,
                    system_prompt: row.get(3)?,
                    created_at: row.get(4)?,
                    updated_at: row.get(5)?,
                })
            })
            .map_err(|e| e.to_string())?;

        let mut items = Vec::new();
        for r in rows.flatten() {
            items.push(r);
        }
        Ok(items)
    }

    pub fn create_conversation(
        &self,
        title: Option<String>,
        model_id: Option<String>,
        system_prompt: Option<String>,
    ) -> Result<Conversation, String> {
        let now = Utc::now().to_rfc3339();
        let conv = Conversation {
            id: Uuid::new_v4().to_string(),
            title: title
                .filter(|t| !t.trim().is_empty())
                .unwrap_or_else(|| "New Session".to_string()),
            model_id,
            system_prompt: system_prompt.unwrap_or_else(|| {
                "You are a precise, helpful AI running locally via PARE (Pendrive AI Runtime Engine).".to_string()
            }),
            created_at: now.clone(),
            updated_at: now,
        };

        let guard = self.conn.lock().unwrap();
        guard
            .execute(
                "INSERT INTO conversations (id, title, model_id, system_prompt, created_at, updated_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
                params![
                    conv.id,
                    conv.title,
                    conv.model_id,
                    conv.system_prompt,
                    conv.created_at,
                    conv.updated_at
                ],
            )
            .map_err(|e| format!("Failed creating conversation: {e}"))?;
        Ok(conv)
    }

    pub fn update_conversation_meta(
        &self,
        id: &str,
        title: Option<&str>,
        system_prompt: Option<&str>,
        model_id: Option<&str>,
    ) -> Result<(), String> {
        let now = Utc::now().to_rfc3339();
        let guard = self.conn.lock().unwrap();
        if let Some(t) = title {
            guard
                .execute(
                    "UPDATE conversations SET title = ?1, updated_at = ?2 WHERE id = ?3",
                    params![t, now, id],
                )
                .map_err(|e| e.to_string())?;
        }
        if let Some(sp) = system_prompt {
            guard
                .execute(
                    "UPDATE conversations SET system_prompt = ?1, updated_at = ?2 WHERE id = ?3",
                    params![sp, now, id],
                )
                .map_err(|e| e.to_string())?;
        }
        if let Some(mid) = model_id {
            guard
                .execute(
                    "UPDATE conversations SET model_id = ?1, updated_at = ?2 WHERE id = ?3",
                    params![mid, now, id],
                )
                .map_err(|e| e.to_string())?;
        }
        Ok(())
    }

    pub fn delete_conversation(&self, id: &str) -> Result<(), String> {
        let guard = self.conn.lock().unwrap();
        guard
            .execute("DELETE FROM conversations WHERE id = ?1", params![id])
            .map_err(|e| format!("Failed deleting conversation: {e}"))?;
        Ok(())
    }

    pub fn get_messages(&self, conversation_id: &str) -> Result<Vec<ChatMessage>, String> {
        let guard = self.conn.lock().unwrap();
        let mut stmt = guard
            .prepare(
                "SELECT id, conversation_id, role, content, reasoning, images_json, tokens_per_sec, completion_tokens, sources_json, created_at
                 FROM messages WHERE conversation_id = ?1 ORDER BY created_at ASC",
            )
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map(params![conversation_id], |row| {
                let images_json: String = row.get(5)?;
                let images: Vec<String> = serde_json::from_str(&images_json).unwrap_or_default();
                let sources_json: String = row.get(8).unwrap_or_else(|_| "[]".to_string());
                let sources: Vec<WebSearchResult> =
                    serde_json::from_str(&sources_json).unwrap_or_default();
                Ok(ChatMessage {
                    id: row.get(0)?,
                    conversation_id: row.get(1)?,
                    role: row.get(2)?,
                    content: row.get(3)?,
                    reasoning: row.get(4)?,
                    images,
                    tokens_per_sec: row.get(6)?,
                    completion_tokens: row.get(7)?,
                    sources,
                    created_at: row.get(9)?,
                })
            })
            .map_err(|e| e.to_string())?;

        let mut msgs = Vec::new();
        for r in rows.flatten() {
            msgs.push(r);
        }
        Ok(msgs)
    }

    pub fn add_message(
        &self,
        conversation_id: &str,
        role: &str,
        content: &str,
        reasoning: Option<&str>,
        images: &[String],
        tokens_per_sec: Option<f64>,
        completion_tokens: Option<u32>,
        sources: &[WebSearchResult],
    ) -> Result<ChatMessage, String> {
        let now = Utc::now().to_rfc3339();
        let id = Uuid::new_v4().to_string();
        let images_json = serde_json::to_string(images).unwrap_or_else(|_| "[]".to_string());
        let sources_json = serde_json::to_string(sources).unwrap_or_else(|_| "[]".to_string());

        let guard = self.conn.lock().unwrap();
        guard
            .execute(
                "INSERT INTO messages (id, conversation_id, role, content, reasoning, images_json, tokens_per_sec, completion_tokens, sources_json, created_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
                params![
                    id,
                    conversation_id,
                    role,
                    content,
                    reasoning,
                    images_json,
                    tokens_per_sec,
                    completion_tokens,
                    sources_json,
                    now
                ],
            )
            .map_err(|e| format!("Failed saving message: {e}"))?;

        guard
            .execute(
                "UPDATE conversations SET updated_at = ?1 WHERE id = ?2",
                params![now, conversation_id],
            )
            .map_err(|e| e.to_string())?;

        Ok(ChatMessage {
            id,
            conversation_id: conversation_id.to_string(),
            role: role.to_string(),
            content: content.to_string(),
            reasoning: reasoning.map(|s| s.to_string()),
            images: images.to_vec(),
            tokens_per_sec,
            completion_tokens,
            sources: sources.to_vec(),
            created_at: now,
        })
    }

    pub fn insert_generated_image(&self, rec: &GeneratedImageRecord) -> Result<(), String> {
        let guard = self.conn.lock().unwrap();
        guard
            .execute(
                "INSERT INTO generated_images (id, prompt, negative_prompt, model_name, width, height, steps, cfg_scale, seed, file_path, elapsed_ms, created_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)",
                params![
                    rec.id,
                    rec.prompt,
                    rec.negative_prompt,
                    rec.model_name,
                    rec.width,
                    rec.height,
                    rec.steps,
                    rec.cfg_scale,
                    rec.seed,
                    rec.file_path,
                    rec.elapsed_ms as i64,
                    rec.created_at
                ],
            )
            .map_err(|e| format!("Failed saving image record: {e}"))?;
        Ok(())
    }

    pub fn list_generated_images(&self) -> Result<Vec<GeneratedImageRecord>, String> {
        let guard = self.conn.lock().unwrap();
        let mut stmt = guard
            .prepare(
                "SELECT id, prompt, negative_prompt, model_name, width, height, steps, cfg_scale, seed, file_path, elapsed_ms, created_at
                 FROM generated_images ORDER BY created_at DESC",
            )
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map([], |row| {
                Ok(GeneratedImageRecord {
                    id: row.get(0)?,
                    prompt: row.get(1)?,
                    negative_prompt: row.get(2)?,
                    model_name: row.get(3)?,
                    width: row.get(4)?,
                    height: row.get(5)?,
                    steps: row.get(6)?,
                    cfg_scale: row.get(7)?,
                    seed: row.get(8)?,
                    file_path: row.get(9)?,
                    data_url: None,
                    elapsed_ms: row.get::<_, i64>(10)? as u64,
                    created_at: row.get(11)?,
                })
            })
            .map_err(|e| e.to_string())?;

        let mut list = Vec::new();
        for r in rows.flatten() {
            list.push(r);
        }
        Ok(list)
    }

    pub fn delete_generated_image(&self, id: &str) -> Result<Option<String>, String> {
        let guard = self.conn.lock().unwrap();
        let file_path: Option<String> = guard
            .query_row(
                "SELECT file_path FROM generated_images WHERE id = ?1",
                params![id],
                |row| row.get(0),
            )
            .ok();
        guard
            .execute("DELETE FROM generated_images WHERE id = ?1", params![id])
            .map_err(|e| format!("Failed deleting image record: {e}"))?;
        Ok(file_path)
    }
}
