//! Deployment of the GPL Vencord-compatible fork.
//!
//! Mechanism (verified against an Equicord installation):
//!   Discord/resources/app.asar  ->  tiny stub requiring
//!   Discord/resources/cosa-nostra.asar  ->  full fork (patcher + renderer + plugins)
//!
//! The original app.asar is always backed up and verified before replacement,
//! and restored on uninstall. Another client mod is never overwritten.

use crate::error::{AppError, AppResult};
use crate::models::{CoreStatus, DiscordInstallation};
use crate::security::{sha256_bytes, sha256_file, validate_id};
use crate::services::asar::AsarArchive;
use crate::services::{compatibility, process};
use crate::storage::{self, Store};
use chrono::Utc;
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};

/// Built from discord-fork/ by scripts/package-fork.mjs.
const FORK_ASAR: &[u8] = include_bytes!("../../resources/cosa-nostra-fork.asar");
const FORK_FILE_NAME: &str = "cosa-nostra.asar";
const MIN_FREE_SPACE: u64 = 48 * 1024 * 1024;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ForkState {
    pub installation_id: String,
    pub discord_version: String,
    pub installed_at: String,
    pub backup_path: String,
    pub backup_sha256: String,
    pub original_asar_sha256: String,
    pub stub_asar_sha256: String,
    pub fork_asar_path: String,
    pub fork_asar_sha256: String,
    /// `_app.asar` existed before installation and was backed up.
    #[serde(default)]
    pub had_underscore: bool,
    #[serde(default)]
    pub underscore_backup_path: Option<String>,
    #[serde(default)]
    pub underscore_backup_sha256: Option<String>,
}

fn state_path(id: &str) -> AppResult<String> {
    validate_id(id, "installation")?;
    Ok(format!("discord-fork/{id}.json"))
}

fn read_state(store: &Store, id: &str) -> AppResult<Option<ForkState>> {
    store.read_json(&state_path(id)?)
}

fn asar_path(install: &DiscordInstallation) -> AppResult<PathBuf> {
    crate::services::discord::validate_resources(Path::new(&install.resources_path))
}

fn fork_path(store: &Store) -> AppResult<PathBuf> {
    store.path(&format!("discord/{FORK_FILE_NAME}"))
}

fn build_stub(target: &Path) -> AppResult<Vec<u8>> {    // JS string escaping: backslashes must be doubled.
    let require_path = target.to_string_lossy().replace('\\', "\\\\").replace('"', "\\\"");
    let mut files = BTreeMap::new();
    files.insert("package.json".to_string(), br#"{"name":"discord","main":"index.js"}"#.to_vec());
    files.insert("index.js".to_string(), format!("require(\"{require_path}\");\n").into_bytes());
    AsarArchive::from_files(files).to_bytes()
}

/// Puts `_app.asar` back in its pre-installation state.
fn restore_underscore(
    store: &Store,
    underscore: &Path,
    had_underscore: bool,
    backup_rel: &Option<String>,
    backup_sha: &Option<String>,
) -> AppResult<()> {
    if had_underscore {
        let rel = backup_rel
            .as_ref()
            .ok_or_else(|| AppError::Security("missing _app.asar backup record".into()))?;
        let backup = store.path(rel)?;
        if !backup.is_file() {
            return Err(AppError::Security("previous _app.asar backup is missing".into()));
        }
        if let Some(expected) = backup_sha {
            if sha256_file(&backup)? != *expected {
                return Err(AppError::Security("_app.asar backup failed verification".into()));
            }
        }
        fs::copy(backup, underscore)?;
    } else if underscore.is_file() {
        fs::remove_file(underscore)?;
    }
    Ok(())
}

fn main_entry_source(archive: &AsarArchive) -> Option<String> {
    let entry = if archive.exists("package.json") {
        let pkg: serde_json::Value = serde_json::from_slice(archive.read_file("package.json").ok()?).ok()?;
        pkg.get("main")?.as_str()?.trim_start_matches("./").to_string()
    } else {
        "index.js".to_string()
    };
    let bytes = archive.read_file(&entry).ok()?;
    Some(String::from_utf8_lossy(bytes).to_string())
}

pub fn status(store: &Store, install: &DiscordInstallation) -> CoreStatus {
    let conflicting = compatibility::detect_client_mod(Path::new(&install.resources_path));
    let mut status = CoreStatus {
        installation_id: install.id.clone(),
        installed: false,
        patched: false,
        backup_available: false,
        backup_created_at: None,
        backup_discord_version: None,
        needs_repair: false,
        detail: "The COSA NOSTRA Discord layer is not installed.".into(),
        conflicting_mod: conflicting.clone(),
        experimental: true,
    };
    let state = read_state(store, &install.id).ok().flatten();
    if let Some(state) = &state {
        status.installed = true;
        status.backup_created_at = Some(state.installed_at.clone());
        status.backup_discord_version = Some(state.discord_version.clone());
        let backup = store.path(&state.backup_path).ok().filter(|p| p.is_file());
        status.backup_available = backup
            .as_ref()
            .and_then(|p| sha256_file(p).ok())
            .map(|hash| hash == state.backup_sha256)
            .unwrap_or(false);
        let current_sha = asar_path(install).ok().and_then(|p| sha256_file(&p).ok());
        let stub_ok = current_sha.as_deref() == Some(state.stub_asar_sha256.as_str());
        // After a Discord update the new `_app.asar` belongs to Discord, not to
        // our recorded original; the stub itself is still valid.
        let same_version = state.discord_version == install.version;
        let underscore_ok = !same_version
            || (Path::new(&install.resources_path).join("_app.asar").is_file()
                && sha256_file(&Path::new(&install.resources_path).join("_app.asar"))
                    .map(|hash| hash == state.original_asar_sha256)
                    .unwrap_or(false));
        let fork_ok = Path::new(&state.fork_asar_path)
            .is_file()
            && sha256_file(Path::new(&state.fork_asar_path))
                .map(|hash| hash == state.fork_asar_sha256)
                .unwrap_or(false);
        status.patched = stub_ok && fork_ok && underscore_ok;
        status.needs_repair = !status.patched || !status.backup_available;
        status.detail = if conflicting.is_some() {
            format!(
                "{} is also installed. COSA NOSTRA will not overwrite it.",
                conflicting.as_deref().unwrap_or("Another client mod")
            )
        } else if status.patched && status.backup_available {
            format!(
                "COSA NOSTRA (Vencord fork) is active for Discord {}. Experimental.",
                install.version
            )
        } else if !status.backup_available {            "The installation backup is missing or corrupted. Uninstall is blocked for safety.".into()
        } else {
            "Discord changed since installation (update or another mod). Repair by reinstalling.".into()
        };
    } else if let Some(name) = &conflicting {
        status.needs_repair = true;
        status.detail = format!(
            "{name} is already installed in this Discord client. COSA NOSTRA refuses to overwrite another client mod."
        );
    }
    status
}

pub fn install(
    store: &Store,
    install: &DiscordInstallation,
    consent: bool,
) -> AppResult<CoreStatus> {
    if !consent {
        return Err(AppError::Invalid(
            "Explicit user consent is required before modifying Discord files.".into(),
        ));
    }
    if let Some(name) = compatibility::detect_client_mod(Path::new(&install.resources_path)) {
        return Err(AppError::Conflict(format!(
            "{name} is already installed in this Discord client. Remove it first: COSA NOSTRA never overwrites another client mod."
        )));
    }
    if read_state(store, &install.id)?.is_some() {
        return Err(AppError::Conflict(
            "COSA NOSTRA is already installed for this Discord client. Uninstall it first.".into(),
        ));
    }
    if store.read_json::<serde_json::Value>(&format!("discord/{}.json", install.id))?.is_some() {
        return Err(AppError::Conflict(
            "The legacy COSA NOSTRA loader is installed. Uninstall it from Installation first.".into(),
        ));
    }
    let asar = asar_path(install)?;
    let original = fs::read(&asar)?;
    let original_sha = sha256_bytes(&original);

    // Never stack on top of another mod (including our own previous stub):
    // two patcher instances cause duplicate IPC handlers.
    if let Ok(parsed) = AsarArchive::parse(&original) {
        if let Some(source) = main_entry_source(&parsed) {
            if !compatibility::external_asar_paths(&source).is_empty() {
                return Err(AppError::Conflict(
                    "This Discord installation is already modified by a client mod or a previous COSA NOSTRA install. Repair Discord before installing."
                        .into(),
                ));
            }
        }
    }

    let resources = Path::new(&install.resources_path);
    let underscore = resources.join("_app.asar");
    if underscore.is_file() {
        if let Ok(bytes) = fs::read(&underscore) {
            if let Ok(arch) = AsarArchive::parse(&bytes) {
                if let Some(source) = main_entry_source(&arch) {
                    if !compatibility::external_asar_paths(&source).is_empty() {
                        return Err(AppError::Conflict(
                            "_app.asar is already a client-mod stub. Repair Discord before installing."
                                .into(),
                        ));
                    }
                }
            }
        }
    }

    storage::ensure_writable_dir(resources)?;
    let free = fs2::available_space(resources)
        .map_err(|_| AppError::Io(std::io::Error::other("cannot read free disk space")))?;
    if free < FORK_ASAR.len() as u64 * 2 + MIN_FREE_SPACE {
        return Err(AppError::Unsupported("Not enough free disk space.".into()));
    }
    let target = fork_path(store)?;
    if let Some(parent) = target.parent() {
        fs::create_dir_all(parent)?;
    }
    if target.exists()
        && sha256_file(&target).ok() != Some(sha256_bytes(FORK_ASAR))
    {
        return Err(AppError::Conflict(format!(
            "{} already exists with different content. Remove it manually only if you are sure it is not used.",
            target.display()
        )));
    }
    if process::is_running(install) {
        // Consent dialog explicitly states Discord will be closed.
        process::close(install)?;
    }

    fs::write(&target, FORK_ASAR)?;
    let fork_sha = sha256_file(&target)?;
    let stub = match build_stub(&target) {
        Ok(stub) => stub,
        Err(err) => {
            let _ = fs::remove_file(&target);
            return Err(err);
        }
    };
    let stub_sha = sha256_bytes(&stub);

    store.ensure()?;
    let stamp = Utc::now().format("%Y%m%d-%H%M%S");
    let backup_rel = format!("backups/discord-fork/{}/app.asar.{stamp}.bak", install.id);
    let backup_abs = store.path(&backup_rel)?;
    if let Some(parent) = backup_abs.parent() {
        fs::create_dir_all(parent)?;
    }
    fs::write(&backup_abs, &original)?;
    let backup_sha = sha256_file(&backup_abs)?;
    if backup_sha != original_sha {
        let _ = fs::remove_file(&target);
        return Err(AppError::Security("Backup verification failed; aborting.".into()));
    }

    // Vencord's patcher loads the original Discord app from `_app.asar`.
    // Preserve any existing archive, then expose the original there.
    let underscore = resources.join("_app.asar");
    let had_underscore = underscore.is_file();
    let mut underscore_backup_path: Option<String> = None;
    let mut underscore_backup_sha256: Option<String> = None;
    if had_underscore {
        let rel = format!("backups/discord-fork/{}/_app.asar.{stamp}.bak", install.id);
        let abs = store.path(&rel)?;
        if let Some(parent) = abs.parent() {
            fs::create_dir_all(parent)?;
        }
        let source_sha = sha256_file(&underscore)?;
        fs::copy(&underscore, &abs)?;
        let copied_sha = sha256_file(&abs)?;
        if source_sha != copied_sha {
            let _ = fs::remove_file(&target);
            return Err(AppError::Security("Existing _app.asar could not be backed up safely.".into()));
        }
        underscore_backup_path = Some(rel);
        underscore_backup_sha256 = Some(copied_sha);
    }
    fs::write(&underscore, &original)?;

    if let Err(err) = storage::replace_file(&asar, &stub) {
        let _ = restore_underscore(store, &underscore, had_underscore, &underscore_backup_path, &underscore_backup_sha256);
        let _ = fs::remove_file(&target);
        return Err(err);
    }
    if sha256_file(&asar)? != stub_sha {
        let _ = storage::replace_file(&asar, &original);
        let _ = restore_underscore(store, &underscore, had_underscore, &underscore_backup_path, &underscore_backup_sha256);
        let _ = fs::remove_file(&target);
        return Err(AppError::Security("Installed archive failed verification; original restored.".into()));
    }

    let state = ForkState {
        installation_id: install.id.clone(),
        discord_version: install.version.clone(),
        installed_at: Utc::now().to_rfc3339(),
        backup_path: backup_rel,
        backup_sha256: backup_sha,
        original_asar_sha256: original_sha,
        stub_asar_sha256: stub_sha,
        fork_asar_path: target.to_string_lossy().to_string(),
        fork_asar_sha256: fork_sha,
        had_underscore,
        underscore_backup_path,
        underscore_backup_sha256,
    };
    store.write_json(&state_path(&install.id)?, &state)?;
    log::info!("installed COSA NOSTRA Discord fork for {}", install.id);
    Ok(status(store, install))
}

/// Replaces the deployed fork archive with the one embedded in this build,
/// keeping the same stub/backup. Used after a COSA NOSTRA update.
pub fn refresh(store: &Store, install: &DiscordInstallation) -> AppResult<CoreStatus> {
    let mut state = read_state(store, &install.id)?
        .ok_or_else(|| AppError::NotFound("COSA NOSTRA is not installed for this Discord client.".into()))?;
    let asar = asar_path(install)?;
    if sha256_file(&asar)? != state.stub_asar_sha256 {
        return Err(AppError::Conflict(
            "Discord changed since installation. Uninstall and reinstall instead.".into(),
        ));
    }
    let target = PathBuf::from(&state.fork_asar_path);
    fs::write(&target, FORK_ASAR)?;
    state.fork_asar_sha256 = sha256_file(&target)?;
    state.installed_at = Utc::now().to_rfc3339();
    store.write_json(&state_path(&install.id)?, &state)?;
    log::info!("refreshed COSA NOSTRA Discord fork for {}", install.id);
    Ok(status(store, install))
}

pub fn uninstall(
    store: &Store,
    install: &DiscordInstallation,
    force: bool,
) -> AppResult<CoreStatus> {
    let state = read_state(store, &install.id)?
        .ok_or_else(|| AppError::NotFound("COSA NOSTRA is not installed for this Discord client.".into()))?;
    let asar = asar_path(install)?;
    let current_sha = sha256_file(&asar)?;

    // Discord updated while COSA NOSTRA was installed: the persistent patcher
    // copied our stub to the new version folder and moved the new Discord
    // archive to `_app.asar`. Restoring our old backup would downgrade Discord,
    // so we restore the new archive instead.
    if state.discord_version != install.version && current_sha == state.stub_asar_sha256 {
        let underscore = Path::new(&install.resources_path).join("_app.asar");
        let new_archive = fs::read(&underscore).map_err(|_| {
            AppError::Conflict(
                "Discord was updated and its new archive could not be located. Reinstall Discord or repair it first."
                    .into(),
            )
        })?;
        if process::is_running(install) {
            process::close(install)?;
        }
        storage::replace_file(&asar, &new_archive)?;
        if sha256_file(&asar)? != sha256_bytes(&new_archive) {
            return Err(AppError::Security("Restored Discord archive failed verification.".into()));
        }
        let _ = fs::remove_file(&underscore);
        let fork = PathBuf::from(&state.fork_asar_path);
        if fork.is_file() && sha256_file(&fork).ok().as_deref() == Some(state.fork_asar_sha256.as_str()) {
            let _ = fs::remove_file(fork);
        }
        store.remove(&state_path(&install.id)?)?;
        log::info!("Discord updated; COSA NOSTRA removed and the new archive restored for {}", install.id);
        return Ok(status(store, install));
    }

    if current_sha != state.stub_asar_sha256 && !force {
        return Err(AppError::Conflict(
            "Discord changed since installation (update or another mod). Restoring the old archive could break Discord. Force removal only if you accept the risk."
                .into(),
        ));
    }
    let backup = store.path(&state.backup_path)?;
    if !backup.is_file() || sha256_file(&backup)? != state.backup_sha256 {
        return Err(AppError::Security("The backup is missing or corrupted. Refusing to touch Discord.".into()));
    }
    let backup_bytes = fs::read(&backup)?;
    if sha256_bytes(&backup_bytes) != state.original_asar_sha256 {
        return Err(AppError::Security("Backup content does not match its recorded hash.".into()));
    }
    if process::is_running(install) {
        process::close(install)?;
    }
    storage::replace_file(&asar, &backup_bytes)?;
    if sha256_file(&asar)? != state.original_asar_sha256 {
        return Err(AppError::Security("Restored archive failed verification. Backup preserved.".into()));
    }
    let underscore = Path::new(&install.resources_path).join("_app.asar");
    restore_underscore(
        store,
        &underscore,
        state.had_underscore,
        &state.underscore_backup_path,
        &state.underscore_backup_sha256,
    )?;
    let fork = Path::new(&state.fork_asar_path);
    if fork.is_file()
        && sha256_file(fork).ok().as_deref() == Some(state.fork_asar_sha256.as_str())
    {
        let _ = fs::remove_file(fork);
    }
    store.remove(&state_path(&install.id)?)?;
    log::info!("uninstalled COSA NOSTRA Discord fork for {}", install.id);
    Ok(status(store, install))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn fake_discord(root: &Path) -> DiscordInstallation {
        let resources = root.join("Discord").join("app-1.0.9001").join("resources");
        fs::create_dir_all(&resources).unwrap();
        let mut files = BTreeMap::new();
        files.insert("package.json".to_string(), br#"{"main":"index.js"}"#.to_vec());
        files.insert("index.js".to_string(), b"console.log('discord');".to_vec());
        fs::write(resources.join("app.asar"), AsarArchive::from_files(files).to_bytes().unwrap()).unwrap();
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
    fn installs_stub_and_restores_original() {
        let data = tempfile::tempdir().unwrap();
        let discord = tempfile::tempdir().unwrap();
        let client = fake_discord(discord.path());
        let store = Store::new(data.path());
        let asar = Path::new(&client.resources_path).join("app.asar");
        let original = fs::read(&asar).unwrap();

        assert!(install(&store, &client, false).is_err());
        let after = install(&store, &client, true).unwrap();
        assert!(after.installed && after.patched && after.backup_available);
        assert!(fork_path(&store).unwrap().is_file());

        let underscore = Path::new(&client.resources_path).join("_app.asar");
        assert!(underscore.is_file());
        assert_eq!(fs::read(&underscore).unwrap(), original);

        let stub = AsarArchive::parse(&fs::read(&asar).unwrap()).unwrap();
        let index = String::from_utf8_lossy(stub.read_file("index.js").unwrap()).to_string();
        assert!(index.contains("cosa-nostra.asar"));
        assert!(index.starts_with("require("));

        let removed = uninstall(&store, &client, false).unwrap();
        assert!(!removed.installed && !removed.patched);
        assert_eq!(fs::read(&asar).unwrap(), original);
        assert!(!fork_path(&store).unwrap().exists());
        assert!(!underscore.exists());
    }

    #[test]
    fn preserves_a_preexisting_underscore_archive() {
        let data = tempfile::tempdir().unwrap();
        let discord = tempfile::tempdir().unwrap();
        let client = fake_discord(discord.path());
        let store = Store::new(data.path());
        let underscore = Path::new(&client.resources_path).join("_app.asar");
        fs::write(&underscore, b"previous client archive").unwrap();

        install(&store, &client, true).unwrap();
        assert_ne!(fs::read(&underscore).unwrap(), b"previous client archive");

        uninstall(&store, &client, false).unwrap();
        assert_eq!(fs::read(&underscore).unwrap(), b"previous client archive");
    }

    #[test]
    fn survives_a_discord_update_and_uninstalls_safely() {
        let data = tempfile::tempdir().unwrap();
        let discord = tempfile::tempdir().unwrap();
        let client = fake_discord(discord.path());
        let store = Store::new(data.path());
        install(&store, &client, true).unwrap();

        // Simulate Discord installing a new version: the patcher copies our stub
        // to the new resources folder and moves the new archive to _app.asar.
        let old_resources = Path::new(&client.resources_path);
        let discord_root = old_resources.parent().unwrap().parent().unwrap();
        let new_resources = discord_root.join("app-1.0.9002").join("resources");
        fs::create_dir_all(&new_resources).unwrap();
        let stub = fs::read(old_resources.join("app.asar")).unwrap();
        let new_discord = AsarArchive::from_files({
            let mut files = BTreeMap::new();
            files.insert("package.json".to_string(), br#"{"main":"index.js"}"#.to_vec());
            files.insert("index.js".to_string(), b"new discord version".to_vec());
            files
        })
        .to_bytes()
        .unwrap();
        fs::write(new_resources.join("_app.asar"), &new_discord).unwrap();
        fs::write(new_resources.join("app.asar"), stub).unwrap();

        let updated = DiscordInstallation {
            version: "1.0.9002".into(),
            app_path: new_resources.parent().unwrap().to_string_lossy().to_string(),
            resources_path: new_resources.to_string_lossy().to_string(),
            ..client.clone()
        };
        let current = status(&store, &updated);
        assert!(current.patched, "the fork stays active after a Discord update: {}", current.detail);

        uninstall(&store, &updated, false).unwrap();
        assert_eq!(fs::read(new_resources.join("app.asar")).unwrap(), new_discord);
        assert!(!new_resources.join("_app.asar").exists());
        assert!(!fork_path(&store).unwrap().exists());
    }

    #[test]
    fn refuses_to_overwrite_another_client_mod() {
        let data = tempfile::tempdir().unwrap();
        let discord = tempfile::tempdir().unwrap();
        let client = fake_discord(discord.path());
        let asar = Path::new(&client.resources_path).join("app.asar");
        let mut files = BTreeMap::new();
        files.insert("package.json".to_string(), br#"{"main":"index.js"}"#.to_vec());
        files.insert("index.js".to_string(), br#"require("C:\\Users\\x\\AppData\\Roaming\\Equicord\\equicord.asar")"#.to_vec());
        fs::write(&asar, AsarArchive::from_files(files).to_bytes().unwrap()).unwrap();
        let store = Store::new(data.path());
        let status = status(&store, &client);
        assert_eq!(status.conflicting_mod.as_deref(), Some("Equicord"));
        assert!(matches!(install(&store, &client, true), Err(AppError::Conflict(_))));
    }

    #[test]
    fn refuses_to_stack_on_existing_stubs() {
        fn stub(require_path: &str) -> Vec<u8> {
            let mut files = BTreeMap::new();
            files.insert("package.json".to_string(), br#"{"main":"index.js"}"#.to_vec());
            files.insert("index.js".to_string(), format!("require({require_path:?});").into_bytes());
            AsarArchive::from_files(files).to_bytes().unwrap()
        }

        let data = tempfile::tempdir().unwrap();
        let discord = tempfile::tempdir().unwrap();
        let client = fake_discord(discord.path());
        let store = Store::new(data.path());
        fs::write(Path::new(&client.resources_path).join("app.asar"), stub("C:\\x\\cosa-nostra.asar")).unwrap();
        assert!(matches!(install(&store, &client, true), Err(AppError::Conflict(_))));

        let data = tempfile::tempdir().unwrap();
        let discord = tempfile::tempdir().unwrap();
        let client = fake_discord(discord.path());
        let store = Store::new(data.path());
        fs::write(Path::new(&client.resources_path).join("_app.asar"), stub("C:\\x\\cosa-nostra.asar")).unwrap();
        assert!(matches!(install(&store, &client, true), Err(AppError::Conflict(_))));
    }

    #[test]
    fn uninstall_refuses_after_external_change() {
        let data = tempfile::tempdir().unwrap();
        let discord = tempfile::tempdir().unwrap();
        let client = fake_discord(discord.path());
        let store = Store::new(data.path());
        install(&store, &client, true).unwrap();
        let asar = Path::new(&client.resources_path).join("app.asar");
        fs::write(&asar, b"changed by discord update").unwrap();
        assert!(uninstall(&store, &client, false).is_err());
    }
}
