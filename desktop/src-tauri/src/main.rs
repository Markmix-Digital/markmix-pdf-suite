// Desktop entry point (Windows, macOS, Linux). Android starts from lib.rs.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    markmix_pdf_suite_lib::run()
}
