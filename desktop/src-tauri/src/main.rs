// Markmix PDF Suite for Windows. The whole suite (every tool, OCR language and AI model) is
// built into this program, so it works with no internet connection.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .run(tauri::generate_context!())
        .expect("error while running Markmix PDF Suite");
}
