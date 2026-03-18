use crate::types::SetupMode;
use serde_json::Value;
use std::fs;
use std::path::PathBuf;

fn devmeter_dir() -> Result<PathBuf, String> {
    let home = dirs::home_dir().ok_or("Cannot find home directory")?;
    let dir = home.join(".devmeter");
    if !dir.exists() {
        fs::create_dir_all(&dir).map_err(|e| format!("Failed to create ~/.devmeter: {}", e))?;
    }
    Ok(dir)
}

fn claude_settings_path() -> Result<PathBuf, String> {
    let home = dirs::home_dir().ok_or("Cannot find home directory")?;
    Ok(home.join(".claude").join("settings.json"))
}

/// Check if Claude Code is installed
#[tauri::command]
pub fn detect_claude_code() -> bool {
    dirs::home_dir()
        .map(|h| h.join(".claude").exists())
        .unwrap_or(false)
}

/// Check if a statusLine is already configured
#[tauri::command]
pub fn check_statusline_conflict() -> Result<Option<String>, String> {
    let settings_path = claude_settings_path()?;
    if !settings_path.exists() {
        return Ok(None);
    }
    let content = fs::read_to_string(&settings_path)
        .map_err(|e| format!("Failed to read Claude settings: {}", e))?;
    let settings: Value = serde_json::from_str(&content)
        .map_err(|e| format!("Failed to parse Claude settings: {}", e))?;

    if let Some(sl) = settings.get("statusLine") {
        if !sl.is_null() {
            return Ok(Some(sl.to_string()));
        }
    }
    Ok(None)
}

/// Write the statusline shell script to ~/.devmeter/statusline.sh
fn write_statusline_script() -> Result<PathBuf, String> {
    let dir = devmeter_dir()?;
    let script_path = dir.join("statusline.sh");
    let context_path = dir.join("context.json");

    let script = format!(
        r#"#!/bin/bash
# DevMeter statusLine script — receives JSON from Claude Code on stdin
# Writes context data to {context_path} for DevMeter to watch
cat > "{context_path}"
"#,
        context_path = context_path.display()
    );

    fs::write(&script_path, &script)
        .map_err(|e| format!("Failed to write statusline script: {}", e))?;

    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let perms = fs::Permissions::from_mode(0o755);
        fs::set_permissions(&script_path, perms)
            .map_err(|e| format!("Failed to set script permissions: {}", e))?;
    }

    Ok(script_path)
}

/// Add statusLine entry to ~/.claude/settings.json
fn add_statusline_to_claude_settings(script_path: &PathBuf) -> Result<(), String> {
    let settings_path = claude_settings_path()?;

    let mut settings: Value = if settings_path.exists() {
        let content = fs::read_to_string(&settings_path)
            .map_err(|e| format!("Failed to read settings: {}", e))?;
        serde_json::from_str(&content)
            .map_err(|e| format!("Failed to parse settings: {}", e))?
    } else {
        serde_json::json!({})
    };

    let obj = settings.as_object_mut().ok_or("Settings is not an object")?;
    obj.insert(
        "statusLine".to_string(),
        serde_json::json!(script_path.to_string_lossy()),
    );

    let content = serde_json::to_string_pretty(&settings)
        .map_err(|e| format!("Failed to serialize settings: {}", e))?;
    fs::write(&settings_path, content)
        .map_err(|e| format!("Failed to write settings: {}", e))?;

    Ok(())
}

/// Add PostCompact hook to ~/.claude/settings.json
fn add_compact_hook() -> Result<(), String> {
    let settings_path = claude_settings_path()?;
    let devmeter = devmeter_dir()?;
    let events_path = devmeter.join("events.jsonl");

    let mut settings: Value = if settings_path.exists() {
        let content = fs::read_to_string(&settings_path)
            .map_err(|e| format!("Failed to read settings: {}", e))?;
        serde_json::from_str(&content)
            .map_err(|e| format!("Failed to parse settings: {}", e))?
    } else {
        serde_json::json!({})
    };

    let hook_command = format!(
        "echo '{{\"trigger\":\"auto\",\"timestamp\":\"'$(date -u +%Y-%m-%dT%H:%M:%SZ)'\"}}' >> \"{}\"",
        events_path.display()
    );

    let hook_entry = serde_json::json!({
        "matcher": "PostCompact",
        "hooks": [{
            "type": "command",
            "command": hook_command
        }]
    });

    let obj = settings.as_object_mut().ok_or("Settings is not an object")?;
    let hooks = obj.entry("hooks").or_insert_with(|| serde_json::json!([]));

    if let Some(arr) = hooks.as_array_mut() {
        let already_exists = arr.iter().any(|h| {
            h.get("hooks")
                .and_then(|a| a.as_array())
                .map(|a| a.iter().any(|cmd| {
                    cmd.get("command")
                        .and_then(|c| c.as_str())
                        .map(|s| s.contains(".devmeter/events.jsonl"))
                        .unwrap_or(false)
                }))
                .unwrap_or(false)
        });

        if !already_exists {
            arr.push(hook_entry);
        }
    }

    let content = serde_json::to_string_pretty(&settings)
        .map_err(|e| format!("Failed to serialize settings: {}", e))?;
    fs::write(&settings_path, content)
        .map_err(|e| format!("Failed to write settings: {}", e))?;

    Ok(())
}

/// Run full setup based on user's chosen mode
#[tauri::command]
pub fn run_setup(mode: SetupMode) -> Result<String, String> {
    devmeter_dir()?;
    add_compact_hook()?;

    if mode == SetupMode::RealTime {
        let script_path = write_statusline_script()?;
        add_statusline_to_claude_settings(&script_path)?;
        Ok("real-time".to_string())
    } else {
        Ok("basic".to_string())
    }
}

/// Get paths DevMeter watches
#[tauri::command]
pub fn get_watch_paths() -> Result<(String, String), String> {
    let dir = devmeter_dir()?;
    Ok((
        dir.join("context.json").to_string_lossy().to_string(),
        dir.join("events.jsonl").to_string_lossy().to_string(),
    ))
}
