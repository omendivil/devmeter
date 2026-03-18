mod types;
mod setup;
mod watcher;

use tauri::tray::{TrayIconBuilder, TrayIconEvent};
use tauri::menu::{Menu, MenuEvent, MenuItem};
use tauri::image::Image;
use tauri::{AppHandle, Manager};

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

            let _tray = TrayIconBuilder::with_id("devmeter-tray")
                .icon(Image::from_bytes(include_bytes!("../icons/tray-normal.png"))?)
                .title("—")
                .tooltip("DevMeter — no session")
                .menu(&menu)
                .on_menu_event(|app: &AppHandle, event: MenuEvent| {
                    if event.id() == "quit" {
                        app.exit(0);
                    }
                })
                .on_tray_icon_event(|tray: &tauri::tray::TrayIcon, event: TrayIconEvent| {
                    if let TrayIconEvent::Click { .. } = event {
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

            // Start file watcher
            let handle = app.handle().clone();
            let home = dirs::home_dir().expect("Cannot find home directory");
            let devmeter_dir = home.join(".devmeter");
            let _ = std::fs::create_dir_all(&devmeter_dir);
            let context_path = devmeter_dir.join("context.json");
            let events_path = devmeter_dir.join("events.jsonl");
            watcher::start_watching(handle, context_path, events_path);

            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
