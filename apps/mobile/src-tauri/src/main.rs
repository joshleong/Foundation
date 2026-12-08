// Prevents an extra console window on Windows in release (the desktop build is for development only).
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    foundation_mobile_lib::run()
}
