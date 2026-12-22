// Prevents an additional console window on Windows in release builds.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use cosa_nostra_lib::services::settings;
use cosa_nostra_lib::storage::Store;
use cosa_nostra_lib::{commands, logging, AppState};
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{Manager, WindowEvent};

fn show_main(app: &tauri::AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            let data_dir = app.path().app_data_dir()?;
            std::fs::create_dir_all(&data_dir)?;
            logging::init(&data_dir, log::LevelFilter::Info)?;
            app.manage(AppState { store: Store::new(data_dir) });
            log::info!("COSA NOSTRA starting");

            let show = MenuItem::with_id(app, "show", "Open COSA NOSTRA", true, None::<&str>)?;
            let quit = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&show, &quit])?;
            let mut tray = TrayIconBuilder::with_id("main-tray").menu(&menu).tooltip("COSA NOSTRA");
            if let Some(icon) = app.default_window_icon().cloned() {
                tray = tray.icon(icon);
            }
            tray.on_menu_event(|app, event| match event.id.as_ref() {
                "show" => show_main(app),
                "quit" => app.exit(0),
                _ => {}
            })
            .on_tray_icon_event(|tray, event| {
                if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = event {
                    show_main(tray.app_handle());
                }
            })
            .build(app)?;
            Ok(())
        })
        .on_window_event(|window, event| match event {
            WindowEvent::CloseRequested { api, .. } => {
                let store = &window.app_handle().state::<AppState>().store;
                let close_to_tray = settings::load(store).map(|s| s.general.close_to_tray).unwrap_or(false);
                if close_to_tray {
                    api.prevent_close();
                    let _ = window.hide();
                }
            }
            WindowEvent::Resized(_) => {
                let store = &window.app_handle().state::<AppState>().store;
                let minimize_to_tray = settings::load(store).map(|s| s.general.minimize_to_tray).unwrap_or(false);
                if minimize_to_tray && window.is_minimized().unwrap_or(false) {
                    let _ = window.hide();
                }
            }
            _ => {}
        })
        .invoke_handler(tauri::generate_handler![
            commands::app_info,
            commands::get_dashboard,
            commands::detect_discord,
            commands::active_client,
            commands::client_profiles,
            commands::client_profile,
            commands::fork_statuses,
            commands::fork_status,
            commands::install_discord_fork,
            commands::refresh_discord_fork,
            commands::uninstall_discord_fork,
            commands::launch_discord,
            commands::restart_discord,
            commands::open_data_folder,
            commands::core_status,
            commands::install_core,
            commands::uninstall_core,
            commands::repair_core,
            commands::sync_runtime,
            commands::read_runtime,
            commands::list_plugins,
            commands::inspect_plugin,
            commands::install_plugin_from_folder,
            commands::set_plugin_enabled,
            commands::uninstall_plugin,
            commands::list_themes,
            commands::read_theme_css,
            commands::export_theme_css,
            commands::create_theme,
            commands::import_theme,
            commands::save_theme_css,
            commands::set_active_theme,
            commands::toggle_theme_favorite,
            commands::delete_theme,
            commands::validate_css,
            commands::marketplace_catalog,
            commands::marketplace_install,
            commands::marketplace_report,
            commands::get_settings,
            commands::save_settings,
            commands::reset_settings,
            commands::list_backups,
            commands::create_backup,
            commands::restore_backup,
            commands::delete_backup,
            commands::export_backup,
            commands::import_backup,
            commands::run_diagnostics,
            commands::export_diagnostics,
            commands::check_updates,
            commands::download_update,
            commands::read_logs,
            commands::clear_logs,
        ])
        .run(tauri::generate_context!())
        .expect("error while running COSA NOSTRA");
}
