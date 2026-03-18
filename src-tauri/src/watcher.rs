use notify::{Config, Event, EventKind, RecommendedWatcher, RecursiveMode, Watcher};
use std::fs;
use std::path::PathBuf;
use std::sync::mpsc;
use tauri::{AppHandle, Emitter};
use tauri::image::Image;

use crate::types::{CompactEvent, ContextData, StatusLinePayload};

const STALENESS_SECS: u64 = 300;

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
                Ok(Err(_)) => {}
                Err(mpsc::RecvTimeoutError::Timeout) => {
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
