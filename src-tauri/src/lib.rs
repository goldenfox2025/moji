use tauri::Manager;

fn focus_existing_window(app: &tauri::AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}

#[cfg(target_os = "macos")]
fn reopen_main_window(app: &tauri::AppHandle) {
    if app.get_webview_window("main").is_some() {
        focus_existing_window(app);
    } else if let Some(config) = app.config().app.windows.first() {
        if let Ok(window) =
            tauri::WebviewWindowBuilder::from_config(app, config).and_then(|b| b.build())
        {
            let _ = window.show();
            let _ = window.set_focus();
        }
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default();
    #[cfg(desktop)]
    let builder = builder.plugin(tauri_plugin_single_instance::init(|app, _, _| {
        // Never build a new WebView window synchronously inside single-instance WM_COPYDATA:
        // if two instances launch simultaneously before "main" finishes creating, building here deadlocks WebView2.
        focus_existing_window(app);
    }));
    let app = builder
        .setup(|app| {
            if let Some(window) = app.get_webview_window("main") {
                #[cfg(target_os = "windows")]
                let _ = window.set_decorations(false);

                // Failsafe in case WebView startup scripts or timers are throttled while hidden (e.g. macOS WKWebView).
                let fallback = window.clone();
                std::thread::spawn(move || {
                    std::thread::sleep(std::time::Duration::from_millis(900));
                    if matches!(fallback.is_visible(), Ok(false)) {
                        let _ = fallback.show();
                        let _ = fallback.set_focus();
                    }
                });
            }
            Ok(())
        })
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_opener::init())
        .build(tauri::generate_context!())
        .expect("error while building tauri application");

    app.run(|_app_handle, _event| {
        #[cfg(target_os = "macos")]
        if let tauri::RunEvent::Reopen {
            has_visible_windows,
            ..
        } = _event
        {
            if !has_visible_windows {
                reopen_main_window(_app_handle);
            }
        }
    });
}
