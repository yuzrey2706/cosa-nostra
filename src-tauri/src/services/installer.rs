//! Discord core installation.
//!
//! Safety rules enforced here:
//!  * only a validated Discord resources directory is touched;
//!  * a byte-for-byte backup with a SHA-256 is created before any change;
//!  * the patched archive is re-parsed and verified before being committed;
//!  * any failure restores the original archive;
//!  * uninstall refuses to overwrite a Discord update it did not produce.
//!
//! The loader is experimental: this build cannot validate it against a live
//! Discord client, so the UI always labels it as such.

use crate::error::{AppError, AppResult};
use crate::models::{CoreStatus, DiscordInstallation};
use crate::security::{sha256_bytes, sha256_file, validate_id};
use crate::services::asar::AsarArchive;
use crate::services::{compatibility, plugins, themes};
use crate::storage::Store;
use chrono::Utc;
use fs2::available_space;
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};

pub const MARKER: &str = "/* COSA NOSTRA loader */";
pub const LOADER_DIR: &str = "cosa-nostra";
const MIN_FREE_SPACE: u64 = 32 * 1024 * 1024;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PatchState {
    pub installation_id: String,
    pub branch: String,
    pub discord_version: String,
    pub patched_at: String,
    pub backup_path: String,
    pub backup_sha256: String,
    pub original_asar_sha256: String,
    pub patched_asar_sha256: String,
    pub main_entry: String,
    pub loader_path: String,
}

fn state_path(id: &str) -> AppResult<String> {
    validate_id(id, "installation")?;
    Ok(format!("discord/{id}.json"))
}

fn read_state(store: &Store, id: &str) -> AppResult<Option<PatchState>> {
    store.read_json(&state_path(id)?)
}

fn asar_path(install: &DiscordInstallation) -> AppResult<PathBuf> {
    crate::services::discord::validate_resources(Path::new(&install.resources_path))
}

fn loader_source(data_dir: &Path) -> String {
    include_str!("../../resources/discord-loader.js").replace(
        "__COSA_DATA_DIR__",
        &serde_json::to_string(&data_dir.to_string_lossy()).unwrap_or_else(|_| "\"\"".into()),
    )
}

fn main_entry(archive: &AsarArchive) -> AppResult<String> {
    if archive.exists("package.json") {
        if let Ok(bytes) = archive.read_file("package.json") {
            if let Ok(pkg) = serde_json::from_slice::<serde_json::Value>(bytes) {
                if let Some(main) = pkg.get("main").and_then(|m| m.as_str()) {
                    let main = main.trim_start_matches("./").replace('\\', "/");
                    if archive.exists(&main) {
                        return Ok(main);
                    }
                }
            }
        }
    }
    for fallback in ["index.js", "app/index.js", "dist/index.js"] {
        if archive.exists(fallback) {
            return Ok(fallback.to_string());
        }
    }
    Err(AppError::Unsupported(
        "Could not locate Discord's main entry point in app.asar.".into(),
    ))
}

fn loader_path_for(entry: &str) -> String {
    let dir = entry.rsplit_once('/').map(|(d, _)| d).unwrap_or("");
    if dir.is_empty() {
        format!("{LOADER_DIR}/loader.js")
    } else {
        format!("{dir}/{LOADER_DIR}/loader.js")
    }
}

fn is_patched(archive: &AsarArchive, entry: &str, loader_path: &str) -> bool {
    let marker_in_entry = archive
        .read_file(entry)
        .map(|bytes| String::from_utf8_lossy(bytes).contains(MARKER))
        .unwrap_or(false);
    marker_in_entry && archive.exists(loader_path)
}

fn check_writable(resources: &Path) -> AppResult<()> {
    crate::storage::ensure_writable_dir(resources)
}

pub fn build_runtime(store: &Store) -> AppResult<String> {
    let theme = themes::active_css(store)?;
    let enabled = plugins::enabled_plugins(store)?;
    let preferences = crate::services::settings::load(store)?.discord_preferences;
    let theme_id = theme.as_ref().map(|(id, _)| id.clone());
    let theme_css = format!(
        "{}\n{}",
        theme.map(|(_, css)| css).unwrap_or_default(),
        discord_preferences_css(&preferences)
    );
    let runtime = serde_json::json!({
        "version": 1,
        "generatedAt": Utc::now().to_rfc3339(),
        "themeId": theme_id,
        "themeCss": theme_css,
        "plugins": enabled
            .into_iter()
            .map(|(plugin, code)| serde_json::json!({
                "id": plugin.manifest.id,
                "name": plugin.manifest.name,
                "permissions": plugin.manifest.permissions,
                "code": code,
            }))
            .collect::<Vec<_>>(),
    });
    store.write_json("runtime.json", &runtime)?;
    Ok(store.path("runtime.json")?.to_string_lossy().to_string())
}

/// Translates COSA NOSTRA Discord preferences into CSS applied by the loader.
/// These are cosmetic overrides, not native Discord settings.
pub fn discord_preferences_css(preferences: &crate::models::DiscordPreferences) -> String {
    let scale = preferences.font_scale as f32 / 100.0;
    let mut css = String::from("\n/* COSA NOSTRA Discord preferences (cosmetic CSS) */\n");
    css.push_str(&format!(".theme-dark, .theme-light, #app-mount {{ font-size: {:.0}% !important; }}\n", scale * 100.0));
    if preferences.message_density == "compact" {
        css.push_str("[class*=\"messageContent_\"], [class*=\"message_\"] { margin-top: 0 !important; padding-top: 1px !important; }\n");
    }
    if preferences.rounded_corners {
        css.push_str("[class*=\"message_\"], [class*=\"card_\"], [class*=\"modal_\"] { border-radius: 12px !important; }\n");
    }
    if preferences.reduced_motion {
        css.push_str("*, *::before, *::after { animation-duration: 0.001ms !important; transition-duration: 0.001ms !important; }\n");
    }
    if preferences.hide_avatars {
        css.push_str("[class*=\"avatar_\"] { display: none !important; }\n");
    }
    if preferences.compact_member_list {
        css.push_str("[class*=\"members_\"] [class*=\"member_\"] { height: 24px !important; }\n");
    }
    css
}

pub fn status(store: &Store, install: &DiscordInstallation) -> CoreStatus {
    let mut status = CoreStatus {
        installation_id: install.id.clone(),
        installed: false,
        patched: false,
        backup_available: false,
        backup_created_at: None,
        backup_discord_version: None,
        needs_repair: false,
        detail: "COSA NOSTRA is not installed for this Discord client.".into(),
        conflicting_mod: None,
        experimental: true,
    };
    let asar = match asar_path(install) {
        Ok(path) => path,
        Err(err) => {
            status.detail = err.to_string();
            status.needs_repair = true;
            return status;
        }
    };
    let state = read_state(store, &install.id).ok().flatten();
    let conflicting = compatibility::detect_client_mod(Path::new(&install.resources_path));
    status.conflicting_mod = conflicting.clone();
    let archive = fs::read(&asar)
        .map_err(AppError::from)
        .and_then(|bytes| AsarArchive::parse(&bytes));
    let (patched, entry) = match (&archive, &state) {
        (Ok(archive), Some(state)) => (
            is_patched(archive, &state.main_entry, &state.loader_path),
            Some(state.main_entry.clone()),
        ),
        _ => (false, None),
    };
    if let Some(state) = &state {
        status.installed = true;
        status.backup_created_at = Some(state.patched_at.clone());
        status.backup_discord_version = Some(state.discord_version.clone());
        let backup = store.path(&state.backup_path).ok().filter(|p| p.is_file());
        status.backup_available = backup
            .as_ref()
            .and_then(|p| sha256_file(p).ok())
            .map(|hash| hash == state.backup_sha256)
            .unwrap_or(false);
    }
    status.patched = patched;
    status.needs_repair = status.installed && (!patched || !status.backup_available);
    status.detail = if let Some(name) = &conflicting {
        format!("{name} is already installed in this Discord client. COSA NOSTRA will not overwrite it: remove it first if you want to use the COSA NOSTRA core.")
    } else if status.installed && patched && status.backup_available {
        format!("COSA NOSTRA core is active (Discord {}). Experimental integration.", install.version)
    } else if status.installed && !status.backup_available {
        "The installation backup is missing or corrupted. Uninstall is blocked; reinstall Discord or restore the backup manually."
            .into()
    } else if status.installed && !patched {
        "COSA NOSTRA files were removed (likely a Discord update). Repair is required.".into()
    } else if entry.is_some() {
        "An unfinished installation was detected.".into()
    } else {
        status.detail.clone()
    };
    status
}

pub fn install(
    store: &Store,
    install: &DiscordInstallation,
    consent: bool,
    _app_version: &str,
) -> AppResult<CoreStatus> {
    if !consent {
        return Err(AppError::Invalid(
            "Explicit user consent is required before modifying Discord files.".into(),
        ));
    }
    if let Some(name) = compatibility::detect_client_mod(Path::new(&install.resources_path)) {
        return Err(AppError::Conflict(format!(
            "{name} is already installed in this Discord client. COSA NOSTRA refuses to overwrite another client mod; remove it first or use the companion features."
        )));
    }
    if crate::services::process::is_running(install) {
        // Consent was given in the install dialog, which states that Discord
        // will be closed. Never touch the archive while the client holds it.
        crate::services::process::close(install)?;
    }
    let asar = asar_path(install)?;
    if read_state(store, &install.id)?.is_some() {
        return Err(AppError::Conflict(
            "COSA NOSTRA is already managed for this installation. Use Repair or Uninstall.".into(),
        ));
    }
    let original = fs::read(&asar)?;
    let original_sha = sha256_bytes(&original);
    let mut archive = AsarArchive::parse(&original)?;
    let entry = main_entry(&archive)?;
    let loader_path = loader_path_for(&entry);
    if is_patched(&archive, &entry, &loader_path) || archive.exists(&loader_path) {
        return Err(AppError::Conflict(
            "COSA NOSTRA files were already found in this Discord installation without a record. Run Diagnostics."
                .into(),
        ));
    }
    let entry_source = String::from_utf8(archive.read_file(&entry)?.to_vec())
        .map_err(|_| AppError::Unsupported("Discord's main entry is not valid UTF-8.".into()))?;

    let resources = Path::new(&install.resources_path);
    let free = available_space(resources).map_err(|_| AppError::Io(std::io::Error::other("cannot read free disk space")))?;
    if free < original.len() as u64 * 2 + MIN_FREE_SPACE {
        return Err(AppError::Unsupported(
            "Not enough free disk space to create a safe backup.".into(),
        ));
    }
    check_writable(resources)?;

    store.ensure()?;
    let stamp = Utc::now().format("%Y%m%d-%H%M%S");
    let backup_rel = format!("backups/discord/{}/app.asar.{stamp}.bak", install.id);
    let backup_abs = store.path(&backup_rel)?;
    if let Some(parent) = backup_abs.parent() {
        fs::create_dir_all(parent)?;
    }
    fs::write(&backup_abs, &original)?;
    let backup_sha = sha256_file(&backup_abs)?;
    if backup_sha != original_sha {
        return Err(AppError::Security("Backup verification failed; aborting.".into()));
    }

    let loader = loader_source(store.root());
    archive.set_file(&loader_path, loader.into_bytes());
    archive.set_file(
        &format!("{LOADER_DIR}/README.txt"),
        b"COSA NOSTRA loader. Managed automatically. Do not edit.\nUninstall from the COSA NOSTRA application to restore the original app.asar.\n"
            .to_vec(),
    );
    archive.set_file(&entry, format!("require(\"./{LOADER_DIR}/loader.js\"); {MARKER}\n{entry_source}").into_bytes());

    // Verify the patched archive in memory before writing anything.
    let patched = archive.to_bytes()?;
    let verify = AsarArchive::parse(&patched)?;
    if !is_patched(&verify, &entry, &loader_path) {
        return Err(AppError::Invalid("Patched archive failed self-verification.".into()));
    }

    crate::storage::replace_file(&asar, &patched)?;
    let patched_sha = sha256_file(&asar)?;
    let state = PatchState {
        installation_id: install.id.clone(),
        branch: install.branch.clone(),
        discord_version: install.version.clone(),
        patched_at: Utc::now().to_rfc3339(),
        backup_path: backup_rel,
        backup_sha256: backup_sha,
        original_asar_sha256: original_sha,
        patched_asar_sha256: patched_sha,
        main_entry: entry,
        loader_path,
    };
    store.write_json(&state_path(&install.id)?, &state)?;
    build_runtime(store)?;
    log::info!("installed COSA NOSTRA core for {}", install.id);
    Ok(status(store, install))
}

pub fn uninstall(store: &Store, install: &DiscordInstallation, force: bool) -> AppResult<CoreStatus> {
    if crate::services::process::is_running(install) {
        return Err(AppError::Conflict(
            "Discord is running. Close it (or use Restart Discord) before uninstalling.".into(),
        ));
    }
    let asar = asar_path(install)?;
    let state = read_state(store, &install.id)?
        .ok_or_else(|| AppError::NotFound("COSA NOSTRA is not installed for this Discord client.".into()))?;
    let backup = store.path(&state.backup_path)?;
    if !backup.is_file() || sha256_file(&backup)? != state.backup_sha256 {
        return Err(AppError::Security(
            "The backup is missing or corrupted. Refusing to touch Discord files.".into(),
        ));
    }
    let current_sha = sha256_file(&asar)?;
    if current_sha != state.patched_asar_sha256 && !force {
        return Err(AppError::Conflict(
            "Discord changed since COSA NOSTRA was installed (likely an update). Restoring the old app.asar could break Discord. Run Repair instead, or force removal if you accept the risk."
                .into(),
        ));
    }
    let backup_bytes = fs::read(&backup)?;
    if sha256_bytes(&backup_bytes) != state.original_asar_sha256 {
        return Err(AppError::Security("Backup content does not match its recorded hash.".into()));
    }
    crate::storage::replace_file(&asar, &backup_bytes)?;
    let restored = sha256_file(&asar)?;
    if restored != state.original_asar_sha256 {
        return Err(AppError::Security(
            "Restored archive failed verification. The backup was preserved.".into(),
        ));
    }
    store.remove(&state_path(&install.id)?)?;
    log::info!("uninstalled COSA NOSTRA core for {}", install.id);
    Ok(status(store, install))
}

pub fn repair(store: &Store, install: &DiscordInstallation, app_version: &str) -> AppResult<CoreStatus> {
    if crate::services::process::is_running(install) {
        return Err(AppError::Conflict(
            "Discord is running. Close it (or use Restart Discord) before repairing.".into(),
        ));
    }
    let asar = asar_path(install)?;
    let state = read_state(store, &install.id)?
        .ok_or_else(|| AppError::NotFound("Nothing to repair: COSA NOSTRA is not installed.".into()))?;
    let bytes = fs::read(&asar)?;
    let mut archive = AsarArchive::parse(&bytes)?;
    if is_patched(&archive, &state.main_entry, &state.loader_path) {
        archive.set_file(&state.loader_path, loader_source(store.root()).into_bytes());
        let entry_source = String::from_utf8(archive.read_file(&state.main_entry)?.to_vec())
            .map_err(|_| AppError::Unsupported("Discord's main entry is not valid UTF-8.".into()))?;
        if !entry_source.contains(MARKER) {
            archive.set_file(
                &state.main_entry,
                format!("require(\"./{LOADER_DIR}/loader.js\"); {MARKER}\n{entry_source}").into_bytes(),
            );
        }
        let patched = archive.to_bytes()?;
        let verify = AsarArchive::parse(&patched)?;
        if !is_patched(&verify, &state.main_entry, &state.loader_path) {
            return Err(AppError::Invalid("Repaired archive failed self-verification.".into()));
        }
        crate::storage::replace_file(&asar, &patched)?;
        let mut updated = state.clone();
        updated.patched_at = Utc::now().to_rfc3339();
        updated.patched_asar_sha256 = sha256_file(&asar)?;
        store.write_json(&state_path(&install.id)?, &updated)?;
        build_runtime(store)?;
        return Ok(status(store, install));
    }
    // Discord updated and our files are gone: archive the stale record (the
    // backup is preserved) and perform a fresh, backed-up installation.
    let stale_rel = format!("discord/stale-{}-{}.json", install.id, Utc::now().format("%Y%m%d-%H%M%S"));
    store.write_json(&stale_rel, &state)?;
    store.remove(&state_path(&install.id)?)?;
    log::warn!("stale COSA NOSTRA state archived to {stale_rel}; reinstalling");
    self::install(store, install, true, app_version)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::BTreeMap;

    fn fake_discord(root: &Path) -> DiscordInstallation {
        let resources = root.join("Discord").join("app-1.0.9001").join("resources");
        fs::create_dir_all(&resources).unwrap();
        let mut files = BTreeMap::new();
        files.insert("package.json".into(), br#"{"main":"index.js"}"#.to_vec());
        files.insert("index.js".into(), b"console.log('discord');".to_vec());
        files.insert("renderer.js".into(), b"renderer".to_vec());
        let archive = AsarArchive::from_files(files);
        fs::write(resources.join("app.asar"), archive.to_bytes().unwrap()).unwrap();
        DiscordInstallation {
            id: "discord".into(),
            branch: "Stable".into(),
            version: "1.0.9001".into(),
            app_path: resources.parent().unwrap().to_string_lossy().to_string(),
            resources_path: resources.to_string_lossy().to_string(),
            has_asar: true,
        }
    }

    #[test]
    fn installs_verifies_and_restores() {
        let data = tempfile::tempdir().unwrap();
        let discord = tempfile::tempdir().unwrap();
        let client = fake_discord(discord.path());
        let store = Store::new(data.path());
        let asar = Path::new(&client.resources_path).join("app.asar");
        let original = fs::read(&asar).unwrap();

        let before = status(&store, &client);
        assert!(!before.installed && !before.patched);

        let after = install(&store, &client, true, "0.1.0").unwrap();
        assert!(after.installed && after.patched && after.backup_available && !after.needs_repair);
        let patched = AsarArchive::parse(&fs::read(&asar).unwrap()).unwrap();
        assert!(patched.exists("cosa-nostra/loader.js"));
        assert!(String::from_utf8_lossy(patched.read_file("index.js").unwrap()).contains(MARKER));

        // A second install is refused.
        assert!(install(&store, &client, true, "0.1.0").is_err());

        let after_uninstall = uninstall(&store, &client, false).unwrap();
        assert!(!after_uninstall.installed && !after_uninstall.patched);
        assert_eq!(fs::read(&asar).unwrap(), original);
    }

    #[test]
    fn requires_consent() {
        let data = tempfile::tempdir().unwrap();
        let discord = tempfile::tempdir().unwrap();
        let client = fake_discord(discord.path());
        let store = Store::new(data.path());
        assert!(install(&store, &client, false, "0.1.0").is_err());
    }

    #[test]
    fn refuses_uninstall_after_external_change() {
        let data = tempfile::tempdir().unwrap();
        let discord = tempfile::tempdir().unwrap();
        let client = fake_discord(discord.path());
        let store = Store::new(data.path());
        install(&store, &client, true, "0.1.0").unwrap();
        let asar = Path::new(&client.resources_path).join("app.asar");
        fs::write(&asar, b"discord updated").unwrap();
        assert!(uninstall(&store, &client, false).is_err());
    }

    #[test]
    fn refuses_to_overwrite_another_client_mod() {
        let data = tempfile::tempdir().unwrap();
        let discord = tempfile::tempdir().unwrap();
        let resources = discord.path().join("Discord").join("app-1.0.9001").join("resources");
        fs::create_dir_all(&resources).unwrap();
        let mut files = BTreeMap::new();
        files.insert("package.json".into(), br#"{"main":"index.js"}"#.to_vec());
        files.insert(
            "index.js".into(),
            br#"require("C:\\Users\\x\\AppData\\Roaming\\Equicord\\equicord.asar")"#.to_vec(),
        );
        fs::write(resources.join("app.asar"), AsarArchive::from_files(files).to_bytes().unwrap()).unwrap();
        let client = DiscordInstallation {
            id: "discord".into(),
            branch: "Stable".into(),
            version: "1.0.9001".into(),
            app_path: resources.parent().unwrap().to_string_lossy().to_string(),
            resources_path: resources.to_string_lossy().to_string(),
            has_asar: true,
        };
        let store = Store::new(data.path());
        let current = status(&store, &client);
        assert_eq!(current.conflicting_mod.as_deref(), Some("Equicord"));
        let err = install(&store, &client, true, "0.1.0").unwrap_err();
        assert!(matches!(err, AppError::Conflict(_)));
    }

    #[test]
    fn writes_runtime_snapshot() {
        let data = tempfile::tempdir().unwrap();
        let store = Store::new(data.path());
        let path = build_runtime(&store).unwrap();
        assert!(Path::new(&path).is_file());
        let runtime: serde_json::Value = store.read_json("runtime.json").unwrap().unwrap();
        assert_eq!(runtime["version"], 1);
        assert!(runtime["themeCss"].as_str().unwrap().contains("COSA NOSTRA"));
    }

    #[test]
    fn preferences_become_cosmetic_css() {
        let preferences = crate::models::DiscordPreferences {
            font_scale: 110,
            message_density: "compact".into(),
            rounded_corners: true,
            reduced_motion: true,
            hide_avatars: true,
            compact_member_list: true,
        };
        let css = discord_preferences_css(&preferences);
        assert!(css.contains("110%"));
        assert!(css.contains("border-radius"));
        assert!(css.contains("animation-duration"));
        assert!(css.contains("display: none"));
        assert!(css.contains("height: 24px"));
    }
}
