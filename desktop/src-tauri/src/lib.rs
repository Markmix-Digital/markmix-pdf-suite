// Markmix PDF Suite app (Windows, macOS, Linux and Android). The whole suite, every engine
// (LibreOffice, Ghostscript, FFmpeg, OCR) and every AI model is built in, so it works offline.
//
// On computers the app's files are served from a private address on this computer only
// (http://127.0.0.1:47613). That is what lets LibreOffice and the multi-core video engine run:
// they need the browser engine's "shared memory" mode, which every system browser engine
// (WebView2, WebKit) supports for a normal local web address.
use tauri::{WebviewUrl, WebviewWindowBuilder};

#[cfg(desktop)]
const PORT: u16 = 47613;

#[cfg(desktop)]
fn start_local_server(app: &tauri::AppHandle) -> u16 {
    // Same port every time, so saved settings and documents stay put. If something else is using
    // it, any free port works (the app still runs).
    let server = tiny_http::Server::http(("127.0.0.1", PORT))
        .or_else(|_| tiny_http::Server::http(("127.0.0.1", 0)))
        .expect("could not start the app's local server");
    let port = server.server_addr().to_ip().map(|a| a.port()).unwrap_or(PORT);
    let server = std::sync::Arc::new(server);
    let resolver = std::sync::Arc::new(app.asset_resolver());
    for _ in 0..8 {
        let server = server.clone();
        let resolver = resolver.clone();
        std::thread::spawn(move || {
            for req in server.incoming_requests() {
                let raw = req.url().split(['?', '#']).next().unwrap_or("/").to_string();
                let path = percent_decode(&raw);
                let path = if path == "/" { "/index.html".to_string() } else { path };
                let header = |k: &str, v: &str| tiny_http::Header::from_bytes(k.as_bytes(), v.as_bytes()).unwrap();
                let common = [
                    header("Cross-Origin-Opener-Policy", "same-origin"),
                    header("Cross-Origin-Embedder-Policy", "require-corp"),
                    header("Cross-Origin-Resource-Policy", "same-origin"),
                    header("X-Content-Type-Options", "nosniff"),
                    header("Cache-Control", "no-cache"),
                ];
                let result = match resolver.get(path.clone()) {
                    Some(asset) => {
                        let mime = if path.ends_with(".wasm") { "application/wasm".to_string() }
                            else if path.ends_with(".mjs") || path.ends_with(".js") { "text/javascript".to_string() }
                            else { asset.mime_type.clone() };
                        let mut resp = tiny_http::Response::from_data(asset.bytes).with_header(header("Content-Type", &mime));
                        for h in common { resp.add_header(h); }
                        req.respond(resp)
                    }
                    None => {
                        let mut resp = tiny_http::Response::from_string("Not found").with_status_code(404);
                        for h in common { resp.add_header(h); }
                        req.respond(resp)
                    }
                };
                let _ = result; // a cancelled download is fine
            }
        });
    }
    port
}

#[cfg(desktop)]
fn percent_decode(s: &str) -> String {
    let b = s.as_bytes();
    let mut out = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        if b[i] == b'%' && i + 2 < b.len() {
            if let Ok(v) = u8::from_str_radix(&s[i + 1..i + 3], 16) { out.push(v); i += 3; continue; }
        }
        out.push(b[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .setup(|app| {
            // MX_SELFTEST=1 opens the built-in self-test page (used by the release checks).
            let selftest = std::env::var("MX_SELFTEST").map(|v| v == "1").unwrap_or(false);
            let hash = if selftest { "#/selftest" } else { "" };

            #[cfg(desktop)]
            {
                let port = start_local_server(app.handle());
                let url: tauri::Url = format!("http://127.0.0.1:{port}/{hash}").parse().unwrap();
                // The portable Windows app (unzipped anywhere) updates with the portable zip;
                // the installed one lives under ...\AppData\Local\Markmix PDF Suite.
                let exe = std::env::current_exe().map(|p| p.to_string_lossy().to_lowercase()).unwrap_or_default();
                let portable = cfg!(windows) && !exe.contains("appdata") && !exe.contains("program files");
                WebviewWindowBuilder::new(app, "main", WebviewUrl::External(url))
                    .initialization_script(&format!("window.__MX_PORTABLE__ = {portable};"))
                    .title("Markmix PDF Suite")
                    .inner_size(1200.0, 820.0)
                    .min_inner_size(380.0, 560.0)
                    .center()
                    .disable_drag_drop_handler()
                    .build()?;
            }
            #[cfg(mobile)]
            {
                WebviewWindowBuilder::new(app, "main", WebviewUrl::App(format!("index.html{hash}").into())).build()?;
            }
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running Markmix PDF Suite");
}
