use serde::Deserialize;
use std::fs;
use std::path::PathBuf;

#[derive(Debug, Deserialize)]
struct JsonlRecord {
    #[serde(rename = "type")]
    record_type: Option<String>,
    message: Option<MessageData>,
    timestamp: Option<String>,
}

#[derive(Debug, Deserialize)]
struct MessageData {
    model: Option<String>,
    usage: Option<UsageData>,
}

#[derive(Debug, Deserialize)]
struct UsageData {
    input_tokens: Option<u64>,
    output_tokens: Option<u64>,
    cache_creation_input_tokens: Option<u64>,
    cache_read_input_tokens: Option<u64>,
}

#[derive(Debug, serde::Serialize, Clone)]
pub struct TokenSummary {
    pub total_tokens_5h: u64,
    pub total_tokens_7d: u64,
    pub opus_tokens_7d: u64,
    pub sonnet_tokens_7d: u64,
    pub is_fallback: bool,
}

pub fn parse_usage_from_jsonl() -> Result<TokenSummary, String> {
    let claude_dir = dirs::home_dir()
        .ok_or("Cannot find home directory")?
        .join(".claude")
        .join("projects");

    if !claude_dir.exists() {
        return Err("Claude Code data directory not found".to_string());
    }

    let now = chrono::Utc::now();
    let five_hours_ago = now - chrono::Duration::hours(5);
    let seven_days_ago = now - chrono::Duration::days(7);

    let mut summary = TokenSummary {
        total_tokens_5h: 0,
        total_tokens_7d: 0,
        opus_tokens_7d: 0,
        sonnet_tokens_7d: 0,
        is_fallback: true,
    };

    let jsonl_files = find_jsonl_files(&claude_dir);

    for path in jsonl_files {
        if let Ok(meta) = fs::metadata(&path) {
            if let Ok(modified) = meta.modified() {
                let modified_time: chrono::DateTime<chrono::Utc> = modified.into();
                if modified_time < seven_days_ago {
                    continue;
                }
            }
        }

        if let Ok(content) = fs::read_to_string(&path) {
            for line in content.lines() {
                let record: JsonlRecord = match serde_json::from_str(line) {
                    Ok(r) => r,
                    Err(_) => continue,
                };

                let rtype = record.record_type.as_deref().unwrap_or("");
                if rtype != "assistant" && rtype != "progress" {
                    continue;
                }

                let msg = match &record.message { Some(m) => m, None => continue };
                let usage = match &msg.usage { Some(u) => u, None => continue };

                let tokens = usage.input_tokens.unwrap_or(0)
                    + usage.output_tokens.unwrap_or(0)
                    + usage.cache_creation_input_tokens.unwrap_or(0)
                    + usage.cache_read_input_tokens.unwrap_or(0);

                let ts = match &record.timestamp {
                    Some(t) => match chrono::DateTime::parse_from_rfc3339(t) {
                        Ok(dt) => dt.with_timezone(&chrono::Utc),
                        Err(_) => continue,
                    },
                    None => continue,
                };

                if ts >= seven_days_ago {
                    summary.total_tokens_7d += tokens;
                    let model = msg.model.as_deref().unwrap_or("");
                    if model.contains("opus") { summary.opus_tokens_7d += tokens; }
                    else if model.contains("sonnet") { summary.sonnet_tokens_7d += tokens; }
                }
                if ts >= five_hours_ago {
                    summary.total_tokens_5h += tokens;
                }
            }
        }
    }

    Ok(summary)
}

fn find_jsonl_files(dir: &PathBuf) -> Vec<PathBuf> {
    let mut files = Vec::new();
    if let Ok(entries) = fs::read_dir(dir) {
        for entry in entries.flatten() {
            let path = entry.path();
            if path.is_dir() {
                files.extend(find_jsonl_files(&path));
            } else if path.extension().map_or(false, |ext| ext == "jsonl") {
                files.push(path);
            }
        }
    }
    files
}
