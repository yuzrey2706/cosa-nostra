use crate::error::{AppError, AppResult};
use crate::models::{
    BackupInfo, ClientProfile, CoreStatus, CssValidation, DiagnosticReport, DiscordInstallation,
    InstalledPlugin, InstalledTheme, MarketplaceCatalog, PluginManifest, Settings, UpdateStatus,
};
use crate::services::{
    backups, compatibility, diagnostics, discord, fork, installer, marketplace, plugins, settings,
    themes, updates,
};
use crate::AppState;
use serde::Serialize;
use tauri::{AppHandle, State};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppInfo {
    pub name: String,
    pub version: String,
    pub identifier: String,
    pub data_dir: String,
    pub log_path: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Dashboard {
    pub app_version: String,
    pub installations: Vec<DiscordInstallation>,
    pub core_statuses: Vec<CoreStatus>,
    pub plugin_count: usize,
    pub enabled_plugins: usize,
    pub theme_count: usize,
    pub active_theme: String,
    pub backup_count: usize,
    pub update_configured: bool,
}

fn version(app: &AppHandle) -> String {
    app.package_info().version.to_string()
}

fn installations(store: &crate::storage::Store) -> AppResult<Vec<DiscordInstallation>> {
    let current = settings::load(store)?;
    Ok(discord::detect(current.discord.custom_path.as_deref()))
}

fn find_installation(store: &crate::storage::Store, id: &str) -> AppResult<DiscordInstallation> {
    installations(store)?
        .into_iter()
        .find(|i| i.id == id)
        .ok_or_else(|| AppError::NotFound(format!("Discord installation '{id}' was not found. Refresh detection and try again.")))
}

#[tauri::command]
pub fn app_info(app: AppHandle, state: State<'_, AppState>) -> AppInfo {
    let package = app.package_info();
    AppInfo {
        name: package.name.clone(),
        version: package.version.to_string(),
        identifier: app.config().identifier.clone(),
        data_dir: state.store.root().to_string_lossy().to_string(),
        log_path: state.store.root().join(crate::logging::LOG_FILE).to_string_lossy().to_string(),
    }
}

#[tauri::command]
pub fn get_dashboard(app: AppHandle, state: State<'_, AppState>) -> AppResult<Dashboard> {
    let store = &state.store;
    let current = settings::load(store)?;
    let installations = discord::detect(current.discord.custom_path.as_deref());
    let core_statuses = installations.iter().map(|i| installer::status(store, i)).collect();
    let plugin_list = plugins::list(store)?;
    let theme_list = themes::list(store, &current.appearance.theme_id)?;
    Ok(Dashboard {
        app_version: version(&app),
        installations,
        core_statuses,
        plugin_count: plugin_list.len(),
        enabled_plugins: plugin_list.iter().filter(|p| p.enabled).count(),
        theme_count: theme_list.len(),
        active_theme: current.appearance.theme_id,
        backup_count: backups::list(store)?.len(),
        update_configured: !current.updates.feed_url.is_empty(),
    })
}

#[tauri::command]
pub fn open_data_folder(state: State<'_, AppState>) -> AppResult<()> {
    let path = state.store.root().to_path_buf();
    std::fs::create_dir_all(&path)?;
    #[cfg(windows)]
    {
        std::process::Command::new("explorer")
            .arg(&path)
            .spawn()
            .map_err(|e| AppError::Io(std::io::Error::other(format!("cannot open the data folder: {e}"))))?;
    }
    #[cfg(not(windows))]
    {
        let _ = &path;
    }
    Ok(())
}

#[tauri::command]
pub fn launch_discord(state: State<'_, AppState>, installation_id: String) -> AppResult<()> {
    let install = find_installation(&state.store, &installation_id)?;
    let executable = crate::services::process::client_executable(&install)?;
    std::process::Command::new(executable)
        .spawn()
        .map_err(|e| AppError::Io(std::io::Error::other(format!("cannot start Discord: {e}"))))?;
    Ok(())
}

#[tauri::command]
pub fn restart_discord(state: State<'_, AppState>, installation_id: String) -> AppResult<()> {
    let install = find_installation(&state.store, &installation_id)?;
    crate::services::process::restart(&install)?;
    log::info!("Discord restarted for {installation_id}");
    Ok(())
}

#[tauri::command]
pub fn detect_discord(state: State<'_, AppState>) -> AppResult<Vec<DiscordInstallation>> {
    installations(&state.store)
}

#[tauri::command]
pub fn active_client(state: State<'_, AppState>) -> AppResult<Option<DiscordInstallation>> {
    let detected = installations(&state.store)?;
    let current = settings::load(&state.store)?;
    Ok(discord::choose_active(
        &detected,
        |installation| crate::services::process::is_running(installation),
        current.discord.selected_installation.as_deref(),
        &current.discord.preferred_channel,
    ))
}

#[tauri::command]
pub fn client_profiles(state: State<'_, AppState>) -> AppResult<Vec<ClientProfile>> {
    Ok(installations(&state.store)?.iter().map(compatibility::evaluate).collect())
}

#[tauri::command]
pub fn client_profile(state: State<'_, AppState>, installation_id: String) -> AppResult<ClientProfile> {
    let installation = find_installation(&state.store, &installation_id)?;
    Ok(compatibility::evaluate(&installation))
}

#[tauri::command]
pub fn fork_statuses(state: State<'_, AppState>) -> AppResult<Vec<CoreStatus>> {
    Ok(installations(&state.store)?
        .iter()
        .map(|installation| fork::status(&state.store, installation))
        .collect())
}

#[tauri::command]
pub fn fork_status(state: State<'_, AppState>, installation_id: String) -> AppResult<CoreStatus> {
    let installation = find_installation(&state.store, &installation_id)?;
    Ok(fork::status(&state.store, &installation))
}

#[tauri::command]
pub fn install_discord_fork(
    state: State<'_, AppState>,
    installation_id: String,
    consent: bool,
) -> AppResult<CoreStatus> {
    let installation = find_installation(&state.store, &installation_id)?;
    let result = fork::install(&state.store, &installation, consent)?;
    log::info!("Discord fork install completed for {installation_id}");
    Ok(result)
}

#[tauri::command]
pub fn refresh_discord_fork(
    state: State<'_, AppState>,
    installation_id: String,
) -> AppResult<CoreStatus> {
    let installation = find_installation(&state.store, &installation_id)?;
    let result = fork::refresh(&state.store, &installation)?;
    log::info!("Discord fork files refreshed for {installation_id}");
    Ok(result)
}

#[tauri::command]
pub fn uninstall_discord_fork(
    state: State<'_, AppState>,
    installation_id: String,
    force: bool,
) -> AppResult<CoreStatus> {
    let installation = find_installation(&state.store, &installation_id)?;
    let result = fork::uninstall(&state.store, &installation, force)?;
    log::info!("Discord fork uninstall completed for {installation_id}");
    Ok(result)
}

#[tauri::command]
pub fn core_status(state: State<'_, AppState>, installation_id: String) -> AppResult<CoreStatus> {
    let install = find_installation(&state.store, &installation_id)?;
    Ok(installer::status(&state.store, &install))
}

#[tauri::command]
pub fn install_core(
    app: AppHandle,
    state: State<'_, AppState>,
    installation_id: String,
    consent: bool,
) -> AppResult<CoreStatus> {
    let install = find_installation(&state.store, &installation_id)?;
    let result = installer::install(&state.store, &install, consent, &version(&app))?;
    log::info!("core install requested for {}", installation_id);
    Ok(result)
}

#[tauri::command]
pub fn uninstall_core(
    state: State<'_, AppState>,
    installation_id: String,
    force: bool,
) -> AppResult<CoreStatus> {
    let install = find_installation(&state.store, &installation_id)?;
    let result = installer::uninstall(&state.store, &install, force)?;
    log::info!("core uninstall requested for {}", installation_id);
    Ok(result)
}

#[tauri::command]
pub fn repair_core(
    app: AppHandle,
    state: State<'_, AppState>,
    installation_id: String,
) -> AppResult<CoreStatus> {
    let install = find_installation(&state.store, &installation_id)?;
    let result = installer::repair(&state.store, &install, &version(&app))?;
    log::info!("core repair requested for {}", installation_id);
    Ok(result)
}

#[tauri::command]
pub fn sync_runtime(state: State<'_, AppState>) -> AppResult<String> {
    installer::build_runtime(&state.store)
}

#[tauri::command]
pub fn read_runtime(state: State<'_, AppState>) -> AppResult<String> {
    Ok(state
        .store
        .read_text("runtime.json")?
        .unwrap_or_else(|| "{\"message\":\"runtime.json has not been generated yet\"}".into()))
}

// ---------------------------------------------------------------------------
// Plugins
// ---------------------------------------------------------------------------

#[tauri::command]
pub fn list_plugins(state: State<'_, AppState>) -> AppResult<Vec<InstalledPlugin>> {
    plugins::list(&state.store)
}

#[tauri::command]
pub fn inspect_plugin(app: AppHandle, path: String) -> AppResult<PluginManifest> {
    plugins::inspect(std::path::Path::new(&path), &version(&app))
}

#[tauri::command]
pub fn install_plugin_from_folder(    app: AppHandle,
    state: State<'_, AppState>,
    path: String,
) -> AppResult<InstalledPlugin> {
    let installed = plugins::install_from_dir(&state.store, std::path::Path::new(&path), "local", &version(&app))?;
    installer::build_runtime(&state.store)?;
    log::info!("installed plugin {}", installed.manifest.id);
    Ok(installed)
}

#[tauri::command]
pub fn set_plugin_enabled(
    state: State<'_, AppState>,
    plugin_id: String,
    enabled: bool,
) -> AppResult<Vec<InstalledPlugin>> {
    let list = plugins::set_enabled(&state.store, &plugin_id, enabled)?;
    installer::build_runtime(&state.store)?;
    Ok(list)
}

#[tauri::command]
pub fn uninstall_plugin(state: State<'_, AppState>, plugin_id: String) -> AppResult<Vec<InstalledPlugin>> {
    let list = plugins::uninstall(&state.store, &plugin_id)?;
    installer::build_runtime(&state.store)?;
    Ok(list)
}

// ---------------------------------------------------------------------------
// Themes
// ---------------------------------------------------------------------------

#[tauri::command]
pub fn list_themes(state: State<'_, AppState>) -> AppResult<Vec<InstalledTheme>> {
    let current = settings::load(&state.store)?;
    themes::list(&state.store, &current.appearance.theme_id)
}

#[tauri::command]
pub fn read_theme_css(state: State<'_, AppState>, theme_id: String) -> AppResult<String> {
    themes::read_css(&state.store, &theme_id)
}

#[tauri::command]
pub fn export_theme_css(state: State<'_, AppState>, theme_id: String, destination: String) -> AppResult<()> {
    themes::export(&state.store, &theme_id, std::path::Path::new(&destination))
}

#[tauri::command]
pub fn create_theme(
    state: State<'_, AppState>,
    name: String,
    author: String,
    description: String,
    css: String,
) -> AppResult<InstalledTheme> {
    themes::create(&state.store, &name, &author, &description, &css)
}

#[tauri::command]
pub fn import_theme(state: State<'_, AppState>, path: String) -> AppResult<InstalledTheme> {
    themes::import_css(&state.store, std::path::Path::new(&path))
}

#[tauri::command]
pub fn save_theme_css(
    state: State<'_, AppState>,
    theme_id: String,
    css: String,
) -> AppResult<InstalledTheme> {
    let theme = themes::save_css(&state.store, &theme_id, &css)?;
    installer::build_runtime(&state.store)?;
    Ok(theme)
}

#[tauri::command]
pub fn set_active_theme(state: State<'_, AppState>, theme_id: String) -> AppResult<Vec<InstalledTheme>> {
    let list = themes::set_active(&state.store, &theme_id)?;
    installer::build_runtime(&state.store)?;
    Ok(list)
}

#[tauri::command]
pub fn toggle_theme_favorite(state: State<'_, AppState>, theme_id: String) -> AppResult<()> {
    themes::toggle_favorite(&state.store, &theme_id)
}

#[tauri::command]
pub fn delete_theme(state: State<'_, AppState>, theme_id: String) -> AppResult<Vec<InstalledTheme>> {
    let list = themes::delete(&state.store, &theme_id)?;
    installer::build_runtime(&state.store)?;
    Ok(list)
}

#[tauri::command]
pub fn validate_css(css: String) -> CssValidation {
    themes::validate_css(&css)
}

// ---------------------------------------------------------------------------
// Marketplace
// ---------------------------------------------------------------------------

#[tauri::command]
pub fn marketplace_catalog(state: State<'_, AppState>) -> AppResult<MarketplaceCatalog> {
    marketplace::catalog(&state.store)
}

#[tauri::command]
pub fn marketplace_install(
    app: AppHandle,
    state: State<'_, AppState>,
    item_id: String,
) -> AppResult<String> {
    marketplace::install(&state.store, &item_id, &version(&app))
}

#[tauri::command]
pub fn marketplace_report(state: State<'_, AppState>, item_id: String, reason: String) -> AppResult<()> {
    marketplace::report(&state.store, &item_id, &reason)
}

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

#[tauri::command]
pub fn get_settings(state: State<'_, AppState>) -> AppResult<Settings> {
    settings::load(&state.store)
}

#[tauri::command]
pub fn save_settings(state: State<'_, AppState>, settings: Settings) -> AppResult<Settings> {
    let saved = settings::save(&state.store, &settings)?;
    crate::services::startup::set_launch_on_startup(saved.general.launch_on_startup)?;
    installer::build_runtime(&state.store)?;
    Ok(saved)
}

#[tauri::command]
pub fn reset_settings(state: State<'_, AppState>) -> AppResult<Settings> {
    let defaults = Settings::default();
    settings::save(&state.store, &defaults)?;
    installer::build_runtime(&state.store)?;
    Ok(defaults)
}

// ---------------------------------------------------------------------------
// Backups
// ---------------------------------------------------------------------------

#[tauri::command]
pub fn list_backups(state: State<'_, AppState>) -> AppResult<Vec<BackupInfo>> {
    backups::list(&state.store)
}

#[tauri::command]
pub fn create_backup(app: AppHandle, state: State<'_, AppState>, name: String) -> AppResult<BackupInfo> {
    backups::create(&state.store, &name, &version(&app))
}

#[tauri::command]
pub fn restore_backup(state: State<'_, AppState>, backup_id: String) -> AppResult<()> {
    backups::restore(&state.store, &backup_id)
}

#[tauri::command]
pub fn delete_backup(state: State<'_, AppState>, backup_id: String) -> AppResult<Vec<BackupInfo>> {
    backups::delete(&state.store, &backup_id)
}

#[tauri::command]
pub fn export_backup(state: State<'_, AppState>, backup_id: String, destination: String) -> AppResult<()> {
    backups::export(&state.store, &backup_id, std::path::Path::new(&destination))
}

#[tauri::command]
pub fn import_backup(state: State<'_, AppState>, source: String) -> AppResult<BackupInfo> {
    backups::import(&state.store, std::path::Path::new(&source))
}

// ---------------------------------------------------------------------------
// Diagnostics, updates, logs
// ---------------------------------------------------------------------------

#[tauri::command]
pub fn run_diagnostics(app: AppHandle, state: State<'_, AppState>) -> AppResult<DiagnosticReport> {
    diagnostics::run(&state.store, &version(&app))
}

#[tauri::command]
pub fn export_diagnostics(
    app: AppHandle,
    state: State<'_, AppState>,
    destination: String,
) -> AppResult<()> {
    let report = diagnostics::run(&state.store, &version(&app))?;
    diagnostics::export(&report, std::path::Path::new(&destination))
}

#[tauri::command]
pub fn check_updates(app: AppHandle, state: State<'_, AppState>) -> AppResult<UpdateStatus> {
    updates::check(&state.store, &version(&app))
}

#[tauri::command]
pub fn download_update(app: AppHandle, state: State<'_, AppState>) -> AppResult<updates::DownloadedUpdate> {
    updates::download(&state.store, &version(&app))
}

#[tauri::command]
pub fn read_logs(state: State<'_, AppState>, lines: Option<usize>) -> AppResult<String> {
    crate::logging::read_tail(&state.store, lines.unwrap_or(300))
}

#[tauri::command]
pub fn clear_logs(state: State<'_, AppState>) -> AppResult<()> {
    crate::logging::clear(&state.store)
}
