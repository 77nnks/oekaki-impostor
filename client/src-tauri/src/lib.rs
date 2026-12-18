// ゲームの中身はすべて TypeScript 側にあり、Rust 側はウィンドウを開くことと、自動更新の仕組みを載せるだけ
// ポータブル版からインストーラを勝手に起動しないよう、インストール先の印を確認する。
#[tauri::command]
fn installed_copy() -> bool {
    std::env::current_exe()
        .ok()
        .and_then(|exe| exe.parent().map(|dir| dir.join(".oekaki-installed")))
        .is_some_and(|marker| marker.is_file())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![installed_copy])
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
