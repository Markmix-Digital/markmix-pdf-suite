// Markmix PDF Suite app (Windows, macOS, Linux and Android). The whole suite, every engine
// (LibreOffice, Ghostscript, FFmpeg, OCR) and every AI model is built in, so it works offline.
use tauri::Manager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .setup(|app| {
            // MX_SELFTEST=1 opens the built-in self-test page (used by the release checks).
            if std::env::var("MX_SELFTEST").map(|v| v == "1").unwrap_or(false) {
                if let Some(w) = app.get_webview_window("main") {
                    let _ = w.eval("location.hash = '#/selftest'");
                }
            }
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running Markmix PDF Suite");
}
