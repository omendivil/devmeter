use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Arc;
use tauri::{AppHandle, Emitter};
use tauri::image::Image;
use tokio::time::Duration;

use crate::keychain;
use crate::oauth;
use crate::jsonl;

const MIN_INTERVAL_SECS: u64 = 300;

fn update_tray(app: &AppHandle, max_util: f64) {
    if let Some(tray) = app.tray_by_id("devmeter-tray") {
        let _ = tray.set_title(Some(&format!("{:.0}%", max_util)));
        let icon_bytes: &[u8] = if max_util >= 90.0 {
            include_bytes!("../icons/tray-danger.png")
        } else if max_util >= 70.0 {
            include_bytes!("../icons/tray-warning.png")
        } else {
            include_bytes!("../icons/tray-normal.png")
        };
        if let Ok(icon) = Image::from_bytes(icon_bytes) {
            let _ = tray.set_icon(Some(icon));
        }
    }
}

async fn do_fetch(app: &AppHandle) -> bool {
    match keychain::read_claude_credentials() {
        Ok(creds) => {
            match oauth::fetch_usage_with_refresh(
                &creds.access_token,
                creds.refresh_token.as_deref(),
            ).await {
                Ok((usage, _new_token)) => {
                    let max_util = [
                        usage.five_hour.as_ref().and_then(|w| w.utilization),
                        usage.seven_day.as_ref().and_then(|w| w.utilization),
                        usage.seven_day_opus.as_ref().and_then(|w| w.utilization),
                        usage.seven_day_sonnet.as_ref().and_then(|w| w.utilization),
                    ].iter().filter_map(|u| *u).fold(0.0_f64, f64::max);

                    update_tray(app, max_util);
                    let _ = app.emit("usage-update", &usage);
                    return true;
                }
                Err(e) if e == "RATE_LIMITED" => {
                    return false;
                }
                Err(e) => {
                    let _ = app.emit("usage-error", format!("OAuth failed: {}", e));
                }
            }
        }
        Err(_) => {}
    }

    match jsonl::parse_usage_from_jsonl() {
        Ok(summary) => {
            let _ = app.emit("usage-fallback", &summary);
            true
        }
        Err(e) => {
            let _ = app.emit("usage-error", format!("No data source available: {}", e));
            false
        }
    }
}

pub fn start_polling(app: AppHandle, interval_secs: u64) {
    let interval_secs = interval_secs.max(MIN_INTERVAL_SECS);
    let backoff_multiplier = Arc::new(AtomicU64::new(0));

    tauri::async_runtime::spawn(async move {
        do_fetch(&app).await;

        loop {
            let backoff = backoff_multiplier.load(Ordering::Relaxed);
            let sleep_secs = if backoff > 0 { interval_secs.max(backoff) } else { interval_secs };
            tokio::time::sleep(Duration::from_secs(sleep_secs)).await;

            let success = do_fetch(&app).await;
            if !success {
                let current = backoff_multiplier.load(Ordering::Relaxed);
                let next = if current == 0 { 600 } else { (current * 2).min(2400) };
                backoff_multiplier.store(next, Ordering::Relaxed);
            } else {
                backoff_multiplier.store(0, Ordering::Relaxed);
            }
        }
    });
}
