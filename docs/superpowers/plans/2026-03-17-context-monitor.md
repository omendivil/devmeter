# Context Monitor Implementation Plan

> **For agentic workers:** REQUIRED: Use superpowers:subagent-driven-development (if subagents available) or superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace DevMeter's OAuth-based API usage tracking with local context window monitoring powered by Claude Code's statusLine and hooks.

**Architecture:** Tauri desktop app with a Rust backend that watches local files (`~/.devmeter/context.json`, `~/.devmeter/events.jsonl`) for real-time context data from Claude Code. Frontend displays a horizontal context bar with threshold warnings. First-launch setup auto-configures Claude Code's statusLine and hooks with user permission.

**Tech Stack:** Tauri 2.0, Rust (notify crate for fs watching, serde for JSON), React 19, Zustand, Tailwind CSS 4, tauri-plugin-notification, tauri-plugin-store.

**Spec:** `docs/superpowers/specs/2026-03-17-context-monitor-design.md`

---

## File Structure

### Rust Backend (`src-tauri/src/`)

| File | Action | Responsibility |
|------|--------|----------------|
| `main.rs` | Keep | Entry point (no changes) |
| `lib.rs` | Modify | Wire new modules, register Tauri commands |
| `types.rs` | Create | `ContextData`, `CompactEvent`, `SetupMode` structs |
| `watcher.rs` | Create | File watcher using `notify` crate, emits Tauri events |
| `setup.rs` | Create | Write statusline script, modify `~/.claude/settings.json`, register hooks |
| `keychain.rs` | Delete | No longer needed |
| `oauth.rs` | Delete | No longer needed |
| `jsonl.rs` | Delete | No longer needed |
| `polling.rs` | Delete | No longer needed |

### Frontend (`src/`)

| File | Action | Responsibility |
|------|--------|----------------|
| `types.ts` | Rewrite | `ContextData`, `CompactEvent`, `AppState` types |
| `stores/context.ts` | Create | Zustand store for context window state |
| `stores/usage.ts` | Delete | Replaced by context.ts |
| `hooks/useTauriEvents.ts` | Rewrite | Listen for `context-update`, `compact-event`, `watcher-status` |
| `components/ContextBar.tsx` | Create | Horizontal bar with 80% threshold line, glass style in light mode |
| `components/InfoSection.tsx` | Create | Collapsible `(?)` educational sections |
| `components/SetupFlow.tsx` | Create | First-launch setup screens |
| `components/Settings.tsx` | Rewrite | New settings (display mode, thresholds, notifications, re-run setup) |
| `components/MeterBar.tsx` | Delete | Replaced by ContextBar.tsx |
| `App.tsx` | Rewrite | New layout: context bar, info sections, setup routing |
| `utils/time.ts` | Modify | Add `formatDuration` for session time |
| `utils/format.ts` | Create | `formatTokens` (e.g., 124000 → "124k") |

### Config (`src-tauri/`)

| File | Action | Responsibility |
|------|--------|----------------|
| `Cargo.toml` | Modify | Remove `security-framework`, `reqwest`; add `notify` |
| `capabilities/default.json` | Modify | Add `fs:default` permission for file watching |

---

## Task 1: Remove Old OAuth/API Code

**Files:**
- Delete: `src-tauri/src/keychain.rs`
- Delete: `src-tauri/src/oauth.rs`
- Delete: `src-tauri/src/jsonl.rs`
- Delete: `src-tauri/src/polling.rs`
- Modify: `src-tauri/src/lib.rs`
- Modify: `src-tauri/Cargo.toml`

- [ ] **Step 1: Delete old Rust modules**

Delete these files:
- `src-tauri/src/keychain.rs`
- `src-tauri/src/oauth.rs`
- `src-tauri/src/jsonl.rs`
- `src-tauri/src/polling.rs`

- [ ] **Step 2: Strip lib.rs to bare Tauri shell**

Replace `src-tauri/src/lib.rs` with a minimal version that keeps only the tray icon and window toggle — no modules, no polling:

```rust
use tauri::tray::TrayIconBuilder;
use tauri::menu::{Menu, MenuItem};
use tauri::image::Image;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_store::Builder::default().build())
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            Some(vec![]),
        ))
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            let quit = MenuItem::with_id(app, "quit", "Quit DevMeter", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&quit])?;

            let _tray = TrayIconBuilder::new()
                .id("devmeter-tray")
                .icon(Image::from_bytes(include_bytes!("../icons/tray-normal.png")).unwrap())
                .title("—")
                .tooltip("DevMeter — no session")
                .menu(&menu)
                .on_menu_event(|app, event| {
                    if event.id() == "quit" {
                        app.exit(0);
                    }
                })
                .on_tray_icon_event(|tray, event| {
                    if let tauri::tray::TrayIconEvent::Click { .. } = event {
                        if let Some(window) = tray.app_handle().get_webview_window("main") {
                            if window.is_visible().unwrap_or(false) {
                                let _ = window.hide();
                            } else {
                                let _ = window.show();
                                let _ = window.set_focus();
                            }
                        }
                    }
                })
                .build(app)?;

            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
```

- [ ] **Step 3: Update Cargo.toml — remove old deps, add notify**

Remove `security-framework` and `reqwest`. Add `notify`:

```toml
[dependencies]
tauri = { version = "2", features = ["tray-icon"] }
tauri-plugin-opener = "2"
serde = { version = "1", features = ["derive"] }
serde_json = "1"
tauri-plugin-notification = "2.3.3"
tauri-plugin-store = "2.4.2"
tauri-plugin-autostart = "2.5.1"
tokio = { version = "1.50.0", features = ["time"] }
chrono = { version = "0.4.44", features = ["serde"] }
dirs = "6.0.0"
notify = { version = "7", features = ["macos_fsevent"] }
```

- [ ] **Step 4: Verify it compiles**

Run: `cd src-tauri && cargo check`
Expected: compiles with no errors (may have warnings about unused deps — that's fine)

- [ ] **Step 5: Commit**

```bash
git add -A
git commit -m "refactor: remove OAuth/API code, strip to bare Tauri shell"
```

---

## Task 2: Rust Types and Setup Module

**Files:**
- Create: `src-tauri/src/types.rs`
- Create: `src-tauri/src/setup.rs`
- Modify: `src-tauri/src/lib.rs`

- [ ] **Step 1: Create types.rs**

```rust
use serde::{Deserialize, Serialize};

/// Real-time context data from Claude Code's statusLine
#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct ContextData {
    pub session_id: Option<String>,
    pub total_input_tokens: u64,
    pub total_output_tokens: u64,
    pub context_window_size: u64,
    pub used_percentage: f64,
    pub remaining_percentage: f64,
    pub model_id: Option<String>,
    pub model_name: Option<String>,
    pub cost_usd: Option<f64>,
    pub timestamp: Option<String>,
}

/// Parsed from the raw statusLine JSON payload
#[derive(Debug, Deserialize)]
pub struct StatusLinePayload {
    pub context_window: Option<ContextWindow>,
    pub cost: Option<CostInfo>,
    pub model: Option<ModelInfo>,
    pub session_id: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct ContextWindow {
    pub total_input_tokens: Option<u64>,
    pub total_output_tokens: Option<u64>,
    pub context_window_size: Option<u64>,
    pub used_percentage: Option<f64>,
    pub remaining_percentage: Option<f64>,
}

#[derive(Debug, Deserialize)]
pub struct CostInfo {
    pub total_cost_usd: Option<f64>,
}

#[derive(Debug, Deserialize)]
pub struct ModelInfo {
    pub id: Option<String>,
    pub display_name: Option<String>,
}

/// Compaction event from PostCompact hook
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CompactEvent {
    pub session_id: Option<String>,
    pub trigger: String, // "auto" or "manual"
    pub timestamp: String,
}

/// User's chosen setup mode
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub enum SetupMode {
    RealTime, // statusLine + hooks
    Basic,    // hooks only
    None,     // not yet configured
}

impl Default for SetupMode {
    fn default() -> Self {
        SetupMode::None
    }
}
```

- [ ] **Step 2: Create setup.rs**

```rust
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

    fs::write(&script_path, script)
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

    let hook_entry = serde_json::json!({
        "matcher": "PostCompact",
        "hooks": [{
            "type": "command",
            "command": format!(
                "echo '{{\"session_id\":\"'$SESSION_ID'\",\"trigger\":\"'$TRIGGER'\",\"timestamp\":\"'$(date -u +%Y-%m-%dT%H:%M:%SZ)'\"}}' >> \"{}\"",
                events_path.display()
            )
        }]
    });

    let obj = settings.as_object_mut().ok_or("Settings is not an object")?;
    let hooks = obj.entry("hooks").or_insert_with(|| serde_json::json!([]));

    if let Some(arr) = hooks.as_array_mut() {
        // Check if DevMeter hook already exists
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
    // Always create ~/.devmeter dir
    devmeter_dir()?;

    // Always register hooks (both modes)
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
```

- [ ] **Step 3: Wire modules into lib.rs**

Add `mod types;` and `mod setup;` to `lib.rs`, register Tauri commands:

```rust
mod types;
mod setup;

use tauri::tray::TrayIconBuilder;
use tauri::menu::{Menu, MenuItem};
use tauri::image::Image;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_store::Builder::default().build())
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            Some(vec![]),
        ))
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![
            setup::detect_claude_code,
            setup::check_statusline_conflict,
            setup::run_setup,
            setup::get_watch_paths,
        ])
        .setup(|app| {
            let quit = MenuItem::with_id(app, "quit", "Quit DevMeter", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&quit])?;

            let _tray = TrayIconBuilder::new()
                .id("devmeter-tray")
                .icon(Image::from_bytes(include_bytes!("../icons/tray-normal.png")).unwrap())
                .title("—")
                .tooltip("DevMeter — no session")
                .menu(&menu)
                .on_menu_event(|app, event| {
                    if event.id() == "quit" {
                        app.exit(0);
                    }
                })
                .on_tray_icon_event(|tray, event| {
                    if let tauri::tray::TrayIconEvent::Click { .. } = event {
                        if let Some(window) = tray.app_handle().get_webview_window("main") {
                            if window.is_visible().unwrap_or(false) {
                                let _ = window.hide();
                            } else {
                                let _ = window.show();
                                let _ = window.set_focus();
                            }
                        }
                    }
                })
                .build(app)?;

            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
```

- [ ] **Step 4: Verify it compiles**

Run: `cd src-tauri && cargo check`
Expected: compiles with no errors

- [ ] **Step 5: Commit**

```bash
git add -A
git commit -m "feat: add types and setup module for Claude Code integration"
```

---

## Task 3: File Watcher Module

**Files:**
- Create: `src-tauri/src/watcher.rs`
- Modify: `src-tauri/src/lib.rs`

- [ ] **Step 1: Create watcher.rs**

```rust
use notify::{Config, Event, EventKind, RecommendedWatcher, RecursiveMode, Watcher};
use std::fs;
use std::path::PathBuf;
use std::sync::mpsc;
use tauri::{AppHandle, Emitter};
use tauri::image::Image;

use crate::types::{CompactEvent, ContextData, StatusLinePayload};

const STALENESS_SECS: u64 = 300; // 5 minutes without update → "no session"

fn parse_context_json(path: &PathBuf) -> Option<ContextData> {
    let content = fs::read_to_string(path).ok()?;
    let payload: StatusLinePayload = serde_json::from_str(&content).ok()?;
    let cw = payload.context_window?;

    Some(ContextData {
        session_id: payload.session_id,
        total_input_tokens: cw.total_input_tokens.unwrap_or(0),
        total_output_tokens: cw.total_output_tokens.unwrap_or(0),
        context_window_size: cw.context_window_size.unwrap_or(0),
        used_percentage: cw.used_percentage.unwrap_or(0.0),
        remaining_percentage: cw.remaining_percentage.unwrap_or(100.0),
        model_id: payload.model.as_ref().and_then(|m| m.id.clone()),
        model_name: payload.model.as_ref().and_then(|m| m.display_name.clone()),
        cost_usd: payload.cost.and_then(|c| c.total_cost_usd),
        timestamp: Some(chrono::Utc::now().to_rfc3339()),
    })
}

fn parse_last_compact_event(path: &PathBuf) -> Option<CompactEvent> {
    let content = fs::read_to_string(path).ok()?;
    let last_line = content.lines().last()?;
    serde_json::from_str(last_line).ok()
}

fn update_tray(app: &AppHandle, used_pct: f64) {
    if let Some(tray) = app.tray_by_id("devmeter-tray") {
        let _ = tray.set_title(Some(&format!("{:.0}%", used_pct)));
        let _ = tray.set_tooltip(Some(&format!("DevMeter — {:.0}% context used", used_pct)));

        let icon_bytes: &[u8] = if used_pct >= 90.0 {
            include_bytes!("../icons/tray-danger.png")
        } else if used_pct >= 80.0 {
            include_bytes!("../icons/tray-warning.png")
        } else {
            include_bytes!("../icons/tray-normal.png")
        };
        if let Ok(icon) = Image::from_bytes(icon_bytes) {
            let _ = tray.set_icon(Some(icon));
        }
    }
}

fn set_tray_idle(app: &AppHandle) {
    if let Some(tray) = app.tray_by_id("devmeter-tray") {
        let _ = tray.set_title(Some("—"));
        let _ = tray.set_tooltip(Some("DevMeter — no session"));
        if let Ok(icon) = Image::from_bytes(include_bytes!("../icons/tray-normal.png")) {
            let _ = tray.set_icon(Some(icon));
        }
    }
}

pub fn start_watching(app: AppHandle, context_path: PathBuf, events_path: PathBuf) {
    let (tx, rx) = mpsc::channel::<notify::Result<Event>>();

    let mut watcher = RecommendedWatcher::new(tx, Config::default())
        .expect("Failed to create file watcher");

    // Watch the parent directory (~/.devmeter/) since files may not exist yet
    if let Some(parent) = context_path.parent() {
        let _ = watcher.watch(parent, RecursiveMode::NonRecursive);
    }

    let app_clone = app.clone();

    tauri::async_runtime::spawn_blocking(move || {
        let _watcher = watcher; // keep watcher alive
        let mut last_update = std::time::Instant::now();

        loop {
            match rx.recv_timeout(std::time::Duration::from_secs(STALENESS_SECS)) {
                Ok(Ok(event)) => {
                    match event.kind {
                        EventKind::Modify(_) | EventKind::Create(_) => {
                            for path in &event.paths {
                                if path == &context_path {
                                    if let Some(data) = parse_context_json(&context_path) {
                                        update_tray(&app_clone, data.used_percentage);
                                        let _ = app_clone.emit("context-update", &data);
                                        last_update = std::time::Instant::now();
                                    }
                                } else if path == &events_path {
                                    if let Some(evt) = parse_last_compact_event(&events_path) {
                                        let _ = app_clone.emit("compact-event", &evt);
                                    }
                                }
                            }
                        }
                        _ => {}
                    }
                }
                Ok(Err(_)) => {} // watch error, ignore
                Err(mpsc::RecvTimeoutError::Timeout) => {
                    // No update for STALENESS_SECS — mark as idle
                    if last_update.elapsed().as_secs() >= STALENESS_SECS {
                        set_tray_idle(&app_clone);
                        let _ = app_clone.emit("watcher-status", "idle");
                    }
                }
                Err(mpsc::RecvTimeoutError::Disconnected) => break,
            }
        }
    });
}
```

- [ ] **Step 2: Wire watcher into lib.rs setup**

In `lib.rs`, inside `.setup(|app| { ... })`, after building the tray, add:

```rust
// Start file watcher
let handle = app.handle().clone();
let home = dirs::home_dir().expect("Cannot find home directory");
let devmeter_dir = home.join(".devmeter");
let _ = std::fs::create_dir_all(&devmeter_dir);
let context_path = devmeter_dir.join("context.json");
let events_path = devmeter_dir.join("events.jsonl");
watcher::start_watching(handle, context_path, events_path);
```

And add `mod watcher;` at the top of `lib.rs`.

- [ ] **Step 3: Verify it compiles**

Run: `cd src-tauri && cargo check`
Expected: compiles with no errors

- [ ] **Step 4: Commit**

```bash
git add -A
git commit -m "feat: add file watcher for context.json and events.jsonl"
```

---

## Task 4: Frontend Types, Store, and Event Hook

**Files:**
- Rewrite: `src/types.ts`
- Create: `src/stores/context.ts`
- Delete: `src/stores/usage.ts`
- Rewrite: `src/hooks/useTauriEvents.ts`
- Create: `src/utils/format.ts`

- [ ] **Step 1: Rewrite types.ts**

```typescript
export interface ContextData {
  session_id: string | null;
  total_input_tokens: number;
  total_output_tokens: number;
  context_window_size: number;
  used_percentage: number;
  remaining_percentage: number;
  model_id: string | null;
  model_name: string | null;
  cost_usd: number | null;
  timestamp: string | null;
}

export interface CompactEvent {
  session_id: string | null;
  trigger: 'auto' | 'manual';
  timestamp: string;
}

export type ConnectionStatus = 'connected' | 'idle' | 'setup-required';

export type DisplayMode = 'percentage' | 'bar';

export interface AppSettings {
  displayMode: DisplayMode;
  warningThreshold: number;
  criticalThreshold: number;
  notificationsEnabled: boolean;
  compactNotificationEnabled: boolean;
  launchAtLogin: boolean;
  setupMode: 'real-time' | 'basic' | 'none';
  hasSeenInfoSections: boolean;
}
```

- [ ] **Step 2: Create stores/context.ts**

```typescript
import { create } from 'zustand';
import type { ContextData, CompactEvent, ConnectionStatus } from '../types';

interface ContextStore {
  context: ContextData | null;
  status: ConnectionStatus;
  lastCompact: CompactEvent | null;
  sessionStart: Date | null;
  firedThresholds: Set<number>;

  setContext: (data: ContextData) => void;
  setCompactEvent: (event: CompactEvent) => void;
  setStatus: (status: ConnectionStatus) => void;
  resetSession: () => void;
}

export const useContextStore = create<ContextStore>((set, get) => ({
  context: null,
  status: 'idle',
  lastCompact: null,
  sessionStart: null,
  firedThresholds: new Set(),

  setContext: (data) => set((state) => ({
    context: data,
    status: 'connected',
    sessionStart: state.sessionStart ?? new Date(),
  })),

  setCompactEvent: (event) => set({
    lastCompact: event,
  }),

  setStatus: (status) => set((state) => ({
    status,
    ...(status === 'idle' ? {
      sessionStart: null,
      firedThresholds: new Set(),
    } : {}),
  })),

  resetSession: () => set({
    context: null,
    status: 'idle',
    lastCompact: null,
    sessionStart: null,
    firedThresholds: new Set(),
  }),
}));
```

- [ ] **Step 3: Rewrite hooks/useTauriEvents.ts**

```typescript
import { useEffect } from 'react';
import { listen } from '@tauri-apps/api/event';
import { isPermissionGranted, sendNotification } from '@tauri-apps/plugin-notification';
import { Store } from '@tauri-apps/plugin-store';
import { useContextStore } from '../stores/context';
import type { ContextData, CompactEvent, AppSettings } from '../types';

const DEFAULT_SETTINGS: AppSettings = {
  displayMode: 'percentage',
  warningThreshold: 80,
  criticalThreshold: 90,
  notificationsEnabled: true,
  compactNotificationEnabled: true,
  launchAtLogin: false,
  setupMode: 'none',
  hasSeenInfoSections: false,
};

async function getSettings(): Promise<AppSettings> {
  const store = await Store.load('settings.json');
  const saved = await store.get<AppSettings>('settings');
  return { ...DEFAULT_SETTINGS, ...saved };
}

export function useTauriEvents() {
  const { setContext, setCompactEvent, setStatus } = useContextStore();

  useEffect(() => {
    const unlisteners: Array<Promise<() => void>> = [];

    unlisteners.push(
      listen<ContextData>('context-update', async (event) => {
        setContext(event.payload);

        const settings = await getSettings();
        if (!settings.notificationsEnabled) return;

        const pct = event.payload.used_percentage;
        const granted = await isPermissionGranted();
        if (!granted) return;

        // Read firedThresholds from current store state to avoid stale closure
        const { firedThresholds } = useContextStore.getState();

        if (pct >= settings.criticalThreshold && !firedThresholds.has(settings.criticalThreshold)) {
          sendNotification({
            title: 'DevMeter — Context Critical',
            body: `Context at ${Math.round(pct)}% — auto-compact imminent. Wrap up current work now.`,
          });
          firedThresholds.add(settings.criticalThreshold);
        } else if (pct >= settings.warningThreshold && !firedThresholds.has(settings.warningThreshold)) {
          sendNotification({
            title: 'DevMeter — Context Warning',
            body: `Context at ${Math.round(pct)}% — consider saving important decisions to CLAUDE.md or memory before auto-compact.`,
          });
          firedThresholds.add(settings.warningThreshold);
        }
      })
    );

    unlisteners.push(
      listen<CompactEvent>('compact-event', async (event) => {
        setCompactEvent(event.payload);

        const settings = await getSettings();
        if (!settings.compactNotificationEnabled) return;

        const granted = await isPermissionGranted();
        if (!granted) return;

        sendNotification({
          title: 'DevMeter — Context Compressed',
          body: 'Context was compressed. Previous conversation details may be summarized.',
        });
      })
    );

    unlisteners.push(
      listen<string>('watcher-status', (event) => {
        if (event.payload === 'idle') {
          setStatus('idle');
        }
      })
    );

    return () => {
      unlisteners.forEach((p) => p.then((fn) => fn()));
    };
  }, [setContext, setCompactEvent, setStatus]);
}
```

- [ ] **Step 4: Create utils/format.ts**

```typescript
export function formatTokens(tokens: number): string {
  if (tokens >= 1_000_000) {
    return `${(tokens / 1_000_000).toFixed(1)}M`;
  }
  if (tokens >= 1_000) {
    return `${(tokens / 1_000).toFixed(0)}k`;
  }
  return tokens.toString();
}
```

- [ ] **Step 5: Delete stores/usage.ts**

Delete `src/stores/usage.ts`.

- [ ] **Step 6: Verify TypeScript compiles**

Run: `npx tsc --noEmit`
Expected: may have errors in App.tsx/MeterBar.tsx (they still import old types). That's expected — we'll fix those in the next tasks.

- [ ] **Step 7: Commit**

```bash
git add -A
git commit -m "feat: add context types, store, event hook, and token formatter"
```

---

## Task 5: ContextBar Component

**Files:**
- Create: `src/components/ContextBar.tsx`
- Delete: `src/components/MeterBar.tsx`

- [ ] **Step 1: Create ContextBar.tsx**

```typescript
import type { ContextData } from '../types';
import { formatTokens } from '../utils/format';

function getBarColor(pct: number): string {
  if (pct >= 90) return 'from-red-500 to-red-400';
  if (pct >= 80) return 'from-amber-500 to-yellow-400';
  return 'from-teal-400 to-cyan-400';
}

function getTextColor(pct: number): string {
  if (pct >= 90) return 'text-red-400';
  if (pct >= 80) return 'text-amber-400';
  return 'text-teal-400';
}

export function ContextBar({ context, warningThreshold }: {
  context: ContextData;
  warningThreshold: number;
}) {
  const pct = context.used_percentage;
  const totalTokens = context.total_input_tokens + context.total_output_tokens;

  return (
    <div className="mb-4">
      {/* Bar */}
      <div className="relative w-full h-3 bg-white/20 dark:bg-zinc-800 rounded-full overflow-hidden">
        {/* Fill */}
        <div
          className={`h-full rounded-full bg-gradient-to-r ${getBarColor(pct)} transition-all duration-1000 ease-out
            shadow-[inset_0_1px_1px_rgba(255,255,255,0.4)] dark:shadow-none`}
          style={{ width: `${Math.min(pct, 100)}%` }}
        >
          {/* Glass shine for light mode — hidden in dark mode via dark:hidden */}
          <div className="absolute inset-0 rounded-full bg-gradient-to-b from-white/30 to-transparent h-1/2 dark:hidden" />
        </div>

        {/* Threshold line */}
        <div
          className="absolute top-0 bottom-0 w-px bg-zinc-500/60"
          style={{ left: `${warningThreshold}%` }}
        />
      </div>

      {/* Stats row */}
      <div className="flex justify-between mt-2">
        <span className="text-xs text-zinc-400">
          {formatTokens(totalTokens)} / {formatTokens(context.context_window_size)} tokens
        </span>
        <span className={`text-xs font-bold ${getTextColor(pct)}`}>
          {pct.toFixed(1)}%
        </span>
      </div>

      {/* Remaining */}
      <div className="flex justify-between mt-0.5">
        <span className="text-[10px] text-zinc-600">
          {context.remaining_percentage.toFixed(1)}% remaining
        </span>
        {context.model_name && (
          <span className="text-[10px] text-zinc-500">
            {context.model_name}
          </span>
        )}
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Delete MeterBar.tsx**

Delete `src/components/MeterBar.tsx`.

- [ ] **Step 3: Commit**

```bash
git add -A
git commit -m "feat: add ContextBar component with threshold line and glass style"
```

---

## Task 6: InfoSection Component

**Files:**
- Create: `src/components/InfoSection.tsx`

- [ ] **Step 1: Create InfoSection.tsx**

```typescript
import { useState } from 'react';

interface InfoItem {
  question: string;
  answer: string;
}

const INFO_ITEMS: InfoItem[] = [
  {
    question: 'What is context?',
    answer: 'Claude reads your entire conversation each time it responds. The context window is how much it can hold at once. Opus has a 1M token limit (~750k words).',
  },
  {
    question: 'What happens at 80%?',
    answer: "This is DevMeter's warning threshold. After this point, auto-compact can trigger at any time, compressing your conversation into a summary. Specific details, nuances, and in-progress decisions may be lost.",
  },
  {
    question: 'What should I do?',
    answer: 'Before context compresses, save important decisions: ask Claude to write them to CLAUDE.md, commit your work, or use /memory to persist key context.',
  },
  {
    question: 'What is auto-compact?',
    answer: "When the context window fills up, Claude Code automatically summarizes the conversation to free space. Your CLAUDE.md files are re-read fresh, but anything only discussed in conversation may be simplified or lost.",
  },
];

export function InfoSections({ defaultExpanded }: { defaultExpanded: boolean }) {
  const [expanded, setExpanded] = useState<Set<number>>(
    () => defaultExpanded ? new Set(INFO_ITEMS.map((_, i) => i)) : new Set()
  );

  const toggle = (index: number) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(index)) {
        next.delete(index);
      } else {
        next.add(index);
      }
      return next;
    });
  };

  return (
    <div className="mt-3 pt-3 border-t border-zinc-800">
      {INFO_ITEMS.map((item, i) => (
        <button
          key={i}
          onClick={() => toggle(i)}
          className="w-full text-left mb-1.5 group"
        >
          <div className="flex items-center gap-1.5">
            <span className="text-[10px] text-zinc-600 group-hover:text-zinc-400 transition-colors">
              {expanded.has(i) ? '(−)' : '(?)'}
            </span>
            <span className="text-[11px] text-zinc-500 group-hover:text-zinc-300 transition-colors">
              {item.question}
            </span>
          </div>
          {expanded.has(i) && (
            <p className="text-[10px] text-zinc-600 leading-relaxed mt-1 ml-4">
              {item.answer}
            </p>
          )}
        </button>
      ))}
    </div>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add src/components/InfoSection.tsx
git commit -m "feat: add collapsible info sections with educational content"
```

---

## Task 7: SetupFlow Component

**Files:**
- Create: `src/components/SetupFlow.tsx`

- [ ] **Step 1: Create SetupFlow.tsx**

```typescript
import { useState, useEffect } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { Store } from '@tauri-apps/plugin-store';

type SetupStep = 'detecting' | 'not-installed' | 'conflict' | 'choose-mode' | 'done';

export function SetupFlow({ onComplete }: { onComplete: () => void }) {
  const [step, setStep] = useState<SetupStep>('detecting');
  const [conflictInfo, setConflictInfo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      const installed = await invoke<boolean>('detect_claude_code');
      if (!installed) {
        setStep('not-installed');
        return;
      }
      const existing = await invoke<string | null>('check_statusline_conflict');
      if (existing) {
        setConflictInfo(existing);
        setStep('conflict');
      } else {
        setStep('choose-mode');
      }
    })();
  }, []);

  const runSetup = async (mode: 'real-time' | 'basic') => {
    try {
      const setupMode = mode === 'real-time' ? 'RealTime' : 'Basic';
      await invoke('run_setup', { mode: setupMode });
      const store = await Store.load('settings.json');
      const saved = await store.get<Record<string, unknown>>('settings') ?? {};
      await store.set('settings', { ...saved, setupMode: mode, hasSeenInfoSections: false });
      await store.save();
      setStep('done');
    } catch (e) {
      setError(String(e));
    }
  };

  if (step === 'detecting') {
    return (
      <div className="bg-zinc-900 text-zinc-100 p-5 h-screen font-sans select-none flex items-center justify-center">
        <span className="text-sm text-zinc-400">Detecting Claude Code...</span>
      </div>
    );
  }

  if (step === 'not-installed') {
    return (
      <div className="bg-zinc-900 text-zinc-100 p-5 h-screen font-sans select-none">
        <h2 className="text-sm font-semibold text-white mb-3">Claude Code Not Found</h2>
        <p className="text-xs text-zinc-400 mb-4 leading-relaxed">
          DevMeter requires Claude Code to be installed. It monitors your context window usage
          during Claude Code sessions.
        </p>
        <a
          href="https://docs.anthropic.com/en/docs/claude-code"
          target="_blank"
          rel="noopener noreferrer"
          className="text-xs text-teal-400 hover:text-teal-300 underline"
        >
          Install Claude Code
        </a>
      </div>
    );
  }

  if (step === 'conflict') {
    return (
      <div className="bg-zinc-900 text-zinc-100 p-5 h-screen font-sans select-none">
        <h2 className="text-sm font-semibold text-white mb-3">Existing StatusLine Detected</h2>
        <p className="text-xs text-zinc-400 mb-4 leading-relaxed">
          Your Claude Code settings already have a statusLine configured. DevMeter won't overwrite it.
        </p>
        <div className="bg-zinc-800 rounded-md p-3 mb-4">
          <code className="text-[10px] text-zinc-500 break-all">{conflictInfo}</code>
        </div>
        <div className="space-y-2">
          <button
            onClick={() => runSetup('basic')}
            className="w-full bg-teal-500/20 text-teal-400 hover:bg-teal-500/30 rounded-md px-3 py-2 text-xs transition-colors"
          >
            Use Basic Mode (hooks only)
          </button>
          <button
            onClick={() => setStep('choose-mode')}
            className="w-full text-zinc-500 hover:text-zinc-300 text-xs transition-colors py-1"
          >
            Override and use Real-Time anyway
          </button>
        </div>
      </div>
    );
  }

  if (step === 'done') {
    return (
      <div className="bg-zinc-900 text-zinc-100 p-5 h-screen font-sans select-none flex flex-col items-center justify-center">
        <div className="w-10 h-10 rounded-full bg-teal-500/20 flex items-center justify-center mb-3">
          <span className="text-teal-400 text-lg">&#10003;</span>
        </div>
        <h2 className="text-sm font-semibold text-white mb-2">DevMeter is set up</h2>
        <p className="text-xs text-zinc-400 text-center mb-4">
          Start a Claude Code session and you'll see your context usage appear.
        </p>
        <button
          onClick={onComplete}
          className="bg-teal-500/20 text-teal-400 hover:bg-teal-500/30 rounded-md px-4 py-2 text-xs transition-colors"
        >
          Done
        </button>
      </div>
    );
  }

  // choose-mode
  return (
    <div className="bg-zinc-900 text-zinc-100 p-5 h-screen font-sans select-none">
      <h2 className="text-sm font-semibold text-white mb-3">Set Up DevMeter</h2>
      <p className="text-xs text-zinc-400 mb-4 leading-relaxed">
        DevMeter can track your context usage in real-time by adding a small config entry to your
        Claude Code settings. This writes a lightweight JSON file after each message — no data
        leaves your machine.
      </p>

      {error && (
        <p className="text-xs text-red-400 mb-3">{error}</p>
      )}

      <div className="space-y-3">
        <button
          onClick={() => runSetup('real-time')}
          className="w-full bg-teal-500/20 hover:bg-teal-500/30 rounded-lg p-3 text-left transition-colors"
        >
          <div className="text-xs font-medium text-teal-400 mb-1">Enable Real-Time Tracking</div>
          <div className="text-[10px] text-zinc-500">
            Adds a statusLine config + hooks. Updates every message. Full context data.
          </div>
        </button>

        <button
          onClick={() => runSetup('basic')}
          className="w-full bg-zinc-800 hover:bg-zinc-700 rounded-lg p-3 text-left transition-colors"
        >
          <div className="text-xs font-medium text-zinc-300 mb-1">Basic Mode</div>
          <div className="text-[10px] text-zinc-500">
            Hooks only. Alerts when context compresses, but no real-time meter.
          </div>
        </button>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add src/components/SetupFlow.tsx
git commit -m "feat: add first-launch setup flow with mode selection"
```

---

## Task 8: Rewrite Settings Component

**Files:**
- Rewrite: `src/components/Settings.tsx`

- [ ] **Step 1: Rewrite Settings.tsx**

```typescript
import { useState, useEffect } from 'react';
import { Store } from '@tauri-apps/plugin-store';
import { enable, disable, isEnabled } from '@tauri-apps/plugin-autostart';
import type { AppSettings, DisplayMode } from '../types';

const DEFAULTS: AppSettings = {
  displayMode: 'percentage',
  warningThreshold: 80,
  criticalThreshold: 90,
  notificationsEnabled: true,
  compactNotificationEnabled: true,
  launchAtLogin: false,
  setupMode: 'none',
  hasSeenInfoSections: false,
};

export function Settings({ onClose, onRerunSetup }: {
  onClose: () => void;
  onRerunSetup: () => void;
}) {
  const [settings, setSettings] = useState<AppSettings>(DEFAULTS);
  const [store, setStore] = useState<Store | null>(null);

  useEffect(() => {
    (async () => {
      const s = await Store.load('settings.json');
      setStore(s);
      const saved = await s.get<AppSettings>('settings');
      if (saved) setSettings({ ...DEFAULTS, ...saved });
      const autostart = await isEnabled();
      setSettings((prev) => ({ ...prev, launchAtLogin: autostart }));
    })();
  }, []);

  const update = async (patch: Partial<AppSettings>) => {
    const next = { ...settings, ...patch };
    setSettings(next);
    if (store) {
      await store.set('settings', next);
      await store.save();
    }
    if ('launchAtLogin' in patch) {
      if (patch.launchAtLogin) { await enable(); } else { await disable(); }
    }
  };

  return (
    <div className="bg-zinc-900 text-zinc-100 p-5 h-screen font-sans select-none overflow-y-auto">
      <div className="flex items-center justify-between mb-5">
        <h2 className="text-sm font-semibold text-white">Settings</h2>
        <button onClick={onClose} className="text-xs text-zinc-500 hover:text-zinc-300 transition-colors">
          Done
        </button>
      </div>

      {/* Display Mode */}
      <div className="mb-4">
        <label className="text-xs text-zinc-400 block mb-2">Menu Bar Display</label>
        <select
          value={settings.displayMode}
          onChange={(e) => update({ displayMode: e.target.value as DisplayMode })}
          className="bg-zinc-800 border border-zinc-700 rounded-md px-3 py-1.5 text-xs text-zinc-200 w-full"
        >
          <option value="percentage">Percentage (42%)</option>
          <option value="bar">Mini Bar</option>
        </select>
      </div>

      {/* Thresholds */}
      <div className="mb-4">
        <label className="text-xs text-zinc-400 block mb-2">
          Warning Threshold: {settings.warningThreshold}%
        </label>
        <input
          type="range"
          min={50}
          max={95}
          value={settings.warningThreshold}
          onChange={(e) => update({ warningThreshold: Number(e.target.value) })}
          className="w-full"
        />
      </div>

      <div className="mb-4">
        <label className="text-xs text-zinc-400 block mb-2">
          Critical Threshold: {settings.criticalThreshold}%
        </label>
        <input
          type="range"
          min={60}
          max={99}
          value={settings.criticalThreshold}
          onChange={(e) => update({ criticalThreshold: Number(e.target.value) })}
          className="w-full"
        />
      </div>

      {/* Notifications */}
      <div className="mb-4">
        <label className="text-xs text-zinc-400 block mb-2">Notifications</label>
        <label className="flex items-center gap-2 mb-2 cursor-pointer">
          <input
            type="checkbox"
            checked={settings.notificationsEnabled}
            onChange={(e) => update({ notificationsEnabled: e.target.checked })}
            className="rounded border-zinc-600"
          />
          <span className="text-xs text-zinc-300">Threshold alerts</span>
        </label>
        <label className="flex items-center gap-2 cursor-pointer">
          <input
            type="checkbox"
            checked={settings.compactNotificationEnabled}
            onChange={(e) => update({ compactNotificationEnabled: e.target.checked })}
            className="rounded border-zinc-600"
          />
          <span className="text-xs text-zinc-300">Auto-compact alerts</span>
        </label>
      </div>

      {/* Launch at login */}
      <div className="mb-4">
        <label className="flex items-center gap-2 cursor-pointer">
          <input
            type="checkbox"
            checked={settings.launchAtLogin}
            onChange={(e) => update({ launchAtLogin: e.target.checked })}
            className="rounded border-zinc-600"
          />
          <span className="text-xs text-zinc-300">Launch at login</span>
        </label>
      </div>

      {/* Setup */}
      <div className="mt-4 pt-4 border-t border-zinc-800">
        <button
          onClick={onRerunSetup}
          className="text-xs text-zinc-500 hover:text-zinc-300 transition-colors"
        >
          Re-run setup...
        </button>
        <p className="text-[10px] text-zinc-600 mt-2">
          Current mode: {settings.setupMode === 'real-time' ? 'Real-Time' : settings.setupMode === 'basic' ? 'Basic' : 'Not configured'}
        </p>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add src/components/Settings.tsx
git commit -m "feat: rewrite Settings for context monitor (thresholds, display mode)"
```

---

## Task 9: Rewrite App.tsx — Main Layout

**Files:**
- Rewrite: `src/App.tsx`
- Modify: `src/utils/time.ts`

- [ ] **Step 1: Add formatDuration to utils/time.ts**

Append to `src/utils/time.ts`:

```typescript
export function formatDuration(start: Date): string {
  const seconds = Math.floor((Date.now() - start.getTime()) / 1000);
  if (seconds < 60) return '<1m';
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  const remainMinutes = minutes % 60;
  return `${hours}h ${remainMinutes}m`;
}
```

- [ ] **Step 2: Rewrite App.tsx**

```typescript
import { useState, useEffect } from 'react';
import { Store } from '@tauri-apps/plugin-store';
import { useTauriEvents } from './hooks/useTauriEvents';
import { useContextStore } from './stores/context';
import { ContextBar } from './components/ContextBar';
import { InfoSections } from './components/InfoSection';
import { SetupFlow } from './components/SetupFlow';
import { Settings } from './components/Settings';
import { timeAgo, formatDuration } from './utils/time';
import type { AppSettings } from './types';

function StatusDot({ status }: { status: string }) {
  const color = status === 'connected'
    ? 'bg-green-400 shadow-green-400/50'
    : 'bg-zinc-600';
  return <div className={`w-1.5 h-1.5 rounded-full ${color} shadow-sm`} />;
}

function App() {
  useTauriEvents();
  const { context, status, sessionStart, lastCompact } = useContextStore();
  const [view, setView] = useState<'main' | 'settings' | 'setup'>('main');
  const [settings, setSettings] = useState<AppSettings | null>(null);

  useEffect(() => {
    (async () => {
      const store = await Store.load('settings.json');
      const saved = await store.get<AppSettings>('settings');
      setSettings(saved);
      if (!saved || saved.setupMode === 'none') {
        setView('setup');
      }
    })();
  }, []);

  if (view === 'setup') {
    return (
      <SetupFlow onComplete={async () => {
        const store = await Store.load('settings.json');
        const saved = await store.get<AppSettings>('settings');
        setSettings(saved);
        setView('main');
      }} />
    );
  }

  if (view === 'settings') {
    return (
      <Settings
        onClose={() => setView('main')}
        onRerunSetup={() => setView('setup')}
      />
    );
  }

  const statusText = status === 'connected'
    ? `Connected${context?.timestamp ? ` — updated ${timeAgo(new Date(context.timestamp))}` : ''}`
    : 'Waiting for Claude Code session...';

  const showInfoExpanded = settings ? !settings.hasSeenInfoSections : true;

  return (
    <div className="bg-zinc-900 text-zinc-100 p-5 h-screen font-sans select-none overflow-y-auto">
      {/* Header */}
      <div className="flex items-center gap-3 mb-5">
        <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-teal-400 to-cyan-500 flex items-center justify-center">
          <svg width="18" height="18" viewBox="0 0 18 18" fill="none">
            <circle cx="9" cy="9" r="7" stroke="white" strokeWidth="2" opacity="0.9" fill="none" />
            <circle cx="9" cy="9" r="3" fill="white" opacity="0.7" />
          </svg>
        </div>
        <div>
          <div className="text-sm font-semibold text-white">DevMeter</div>
          <div className="text-[11px] text-zinc-500">Claude Code</div>
        </div>
        <button
          onClick={() => setView('settings')}
          className="ml-auto text-zinc-600 hover:text-zinc-400 transition-colors text-sm"
        >
          &#9881;
        </button>
      </div>

      {/* Context bar or idle state */}
      {context && status === 'connected' ? (
        <>
          <ContextBar
            context={context}
            warningThreshold={settings?.warningThreshold ?? 80}
          />

          {/* Session info */}
          <div className="flex justify-between text-[10px] text-zinc-500 mb-1">
            {context.model_name && <span>Model: {context.model_name}</span>}
            {sessionStart && <span>Session: {formatDuration(sessionStart)}</span>}
          </div>

          {lastCompact && (
            <div className="text-[10px] text-amber-500/70 mt-1">
              Last compact: {timeAgo(new Date(lastCompact.timestamp))} ({lastCompact.trigger})
            </div>
          )}
        </>
      ) : (
        <div className="text-center py-8 text-zinc-500 text-xs">
          <p>No active session</p>
          <p className="text-[10px] text-zinc-600 mt-1">
            Start a Claude Code session to see context usage
          </p>
        </div>
      )}

      {/* Info sections */}
      <InfoSections defaultExpanded={showInfoExpanded} />

      {/* Status bar */}
      <div className="flex items-center gap-1.5 mt-3 pt-3 border-t border-zinc-800">
        <StatusDot status={status} />
        <span className="text-[11px] text-zinc-600">{statusText}</span>
      </div>
    </div>
  );
}

export default App;
```

- [ ] **Step 3: Mark info sections as seen after first view**

In App.tsx, add an effect after the initial load that marks `hasSeenInfoSections: true`:

```typescript
useEffect(() => {
  if (settings && !settings.hasSeenInfoSections && view === 'main') {
    (async () => {
      const store = await Store.load('settings.json');
      await store.set('settings', { ...settings, hasSeenInfoSections: true });
      await store.save();
    })();
  }
}, [settings, view]);
```

- [ ] **Step 4: Verify frontend compiles**

Run: `npx tsc --noEmit`
Expected: No errors

- [ ] **Step 5: Commit**

```bash
git add -A
git commit -m "feat: rewrite App.tsx with context monitor layout and setup routing"
```

---

## Task 10: Build and Smoke Test

**Files:**
- Modify: `src-tauri/capabilities/default.json` (if needed for fs permissions)

- [ ] **Step 1: Add fs permissions if needed**

Check if `notify` crate needs explicit Tauri filesystem permissions. If the `cargo check` or build fails with permission errors, add `"fs:default"` to `src-tauri/capabilities/default.json`.

- [ ] **Step 2: Full build**

Run: `npm run tauri build -- --debug`
Expected: builds successfully, produces a debug .app bundle

- [ ] **Step 3: Smoke test — launch app**

1. Launch the built app
2. Verify: setup flow appears on first launch
3. Click "Enable Real-Time Tracking"
4. Verify: `~/.devmeter/statusline.sh` exists and is executable
5. Verify: `~/.claude/settings.json` has a `statusLine` entry pointing to the script
6. Verify: `~/.claude/settings.json` has a PostCompact hook entry
7. Verify: tray icon shows "—" (no session)

- [ ] **Step 4: Smoke test — with Claude Code session**

1. Start a Claude Code session
2. Send a message
3. Verify: `~/.devmeter/context.json` is written
4. Verify: DevMeter tray updates from "—" to a percentage
5. Click tray icon, verify popover shows context bar with data

- [ ] **Step 5: Commit any fixes**

```bash
git add -A
git commit -m "fix: build and smoke test fixes"
```

---

## Task 11: Final Cleanup

- [ ] **Step 1: Remove unused CSS/assets**

Check `src/App.css` — remove any styles that referenced old usage components.

- [ ] **Step 2: Update README.md**

Update the project description to reflect the new purpose (context window monitor, not API usage tracker).

- [ ] **Step 3: Final build verification**

Run: `npm run tauri build -- --debug`
Expected: clean build with no warnings

- [ ] **Step 4: Commit**

```bash
git add -A
git commit -m "chore: cleanup unused code and update README"
```
