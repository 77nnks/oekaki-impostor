// Windowsのリリース版でコンソール窓を出さない
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    oekaki_impostor_lib::run()
}
