use crate::error::{AppError, AppResult};
use crate::models::BackupInfo;
use crate::security::validate_id;
use crate::storage::Store;
use chrono::Utc;
use serde::{Deserialize, Serialize};
use std::fs;
use std::io::{Read, Write};
use std::path::{Path, PathBuf};

pub const MANIFEST_ENTRY: &str = "cosa-nostra.json";
pub const SCHEMA: u32 = 1;
const MAX_BACKUP_SIZE: u64 = 64 * 1024 * 1024;
const MAX_ENTRIES: usize = 2000;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupManifest {
    pub schema: u32,
    pub app: String,
    pub app_version: String,
    pub name: String,
    pub created_at: String,
    pub includes: Vec<String>,
}

fn now_stamp() -> String {
    Utc::now().format("%Y%m%d-%H%M%S").to_string()
}

fn backup_rel(id: &str) -> AppResult<String> {
    validate_id(id, "backup")?;
    Ok(format!("backups/{id}.cnbackup"))
}

fn sanitize_name(name: &str) -> AppResult<String> {
    let trimmed = name.trim();
    if trimmed.is_empty() || trimmed.len() > 80 {
        return Err(AppError::Invalid("backup name must be 1-80 characters".into()));
    }
    if trimmed.chars().any(|c| c.is_control()) {
        return Err(AppError::Invalid("backup name contains control characters".into()));
    }
    Ok(trimmed.to_string())
}

/// Backs up only COSA NOSTRA-managed configuration. Discord credentials,
/// tokens and account data are never part of the data directory, and are
/// explicitly excluded by this allow-list approach.
pub fn create(store: &Store, name: &str, app_version: &str) -> AppResult<BackupInfo> {
    let name = sanitize_name(name)?;
    store.ensure()?;
    let id = format!("{}-{}", now_stamp(), &uuid::Uuid::new_v4().to_string()[..8]);
    let relative = backup_rel(&id)?;
    let final_path = store.path(&relative)?;
    if let Some(parent) = final_path.parent() {
        fs::create_dir_all(parent)?;
    }
    let tmp = final_path.with_extension("cnbackup.tmp");

    let mut includes = Vec::new();
    if store.path("settings.json")?.is_file() {
        includes.push("Settings".to_string());
    }
    if store.path("plugins")?.is_dir() {
        includes.push("Plugins".to_string());
    }
    if store.path("themes")?.is_dir() {
        includes.push("Themes".to_string());
    }
    let manifest = BackupManifest {
        schema: SCHEMA,
        app: "cosa-nostra".into(),
        app_version: app_version.into(),
        name: name.clone(),
        created_at: Utc::now().to_rfc3339(),
        includes: includes.clone(),
    };

    let file = fs::File::create(&tmp)?;
    let mut zip = zip::ZipWriter::new(file);
    let options = zip::write::SimpleFileOptions::default()
        .compression_method(zip::CompressionMethod::Deflated)
        .unix_permissions(0o600);
    zip.start_file(MANIFEST_ENTRY, options)?;
    zip.write_all(&serde_json::to_vec_pretty(&manifest)?)?;

    for relative_dir in ["plugins", "themes"] {
        let dir = store.path(relative_dir)?;
        if !dir.is_dir() {
            continue;
        }
        for entry in walkdir::WalkDir::new(&dir).follow_links(false) {
            let entry = entry.map_err(|e| AppError::Io(std::io::Error::other(e)))?;
            if !entry.file_type().is_file() {
                continue;
            }
            let rel = entry
                .path()
                .strip_prefix(store.root())
                .map_err(|_| AppError::Security("backup path escaped the data directory".into()))?;
            let rel_str = rel.to_string_lossy().replace('\\', "/");
            if rel_str.contains("/.staging-") || entry.metadata().map_err(|e| AppError::Io(std::io::Error::other(e)))?.len() > 20 * 1024 * 1024 {
                continue;
            }
            zip.start_file(rel_str, options)?;
            let mut source = fs::File::open(entry.path())?;
            std::io::copy(&mut source, &mut zip)?;
        }
    }
    if let Some(settings) = store.read_text("settings.json")? {
        zip.start_file("settings.json", options)?;
        zip.write_all(settings.as_bytes())?;
    }
    zip.finish()?;
    fs::rename(&tmp, &final_path)?;
    let size = fs::metadata(&final_path)?.len();
    Ok(BackupInfo {
        id,
        name,
        created_at: manifest.created_at,
        size,
        path: final_path.to_string_lossy().to_string(),
        app_version: app_version.into(),
        includes,
    })
}

fn read_manifest(path: &Path) -> AppResult<BackupManifest> {
    let file = fs::File::open(path)?;
    let mut zip = zip::ZipArchive::new(file)?;
    let mut entry = zip
        .by_name(MANIFEST_ENTRY)
        .map_err(|_| AppError::Invalid("not a COSA NOSTRA backup: manifest missing".into()))?;
    let mut text = String::new();
    entry.read_to_string(&mut text)?;
    let manifest: BackupManifest = serde_json::from_str(&text)?;
    if manifest.schema != SCHEMA || manifest.app != "cosa-nostra" {
        return Err(AppError::Invalid("unsupported backup format".into()));
    }
    Ok(manifest)
}

pub fn list(store: &Store) -> AppResult<Vec<BackupInfo>> {
    let dir = store.path("backups")?;
    let mut items = Vec::new();
    if !dir.is_dir() {
        return Ok(items);
    }
    for entry in fs::read_dir(dir)? {
        let entry = entry?;
        let path = entry.path();
        if path.extension().and_then(|e| e.to_str()) != Some("cnbackup") {
            continue;
        }
        let id = path.file_stem().map(|s| s.to_string_lossy().to_string()).unwrap_or_default();
        if validate_id(&id, "backup").is_err() {
            continue;
        }
        match read_manifest(&path) {
            Ok(manifest) => items.push(BackupInfo {
                id,
                name: manifest.name,
                created_at: manifest.created_at,
                size: fs::metadata(&path)?.len(),
                path: path.to_string_lossy().to_string(),
                app_version: manifest.app_version,
                includes: manifest.includes,
            }),
            Err(err) => log::warn!("skipping invalid backup {}: {err}", path.display()),
        }
    }
    items.sort_by(|a, b| b.created_at.cmp(&a.created_at));
    Ok(items)
}

/// Extracts a backup into a staging directory with traversal and size checks.
fn extract_to(store: &Store, path: &Path) -> AppResult<PathBuf> {
    let file = fs::File::open(path)?;
    if file.metadata()?.len() > MAX_BACKUP_SIZE {
        return Err(AppError::Invalid("backup exceeds the 64 MB limit".into()));
    }
    let mut zip = zip::ZipArchive::new(file)?;
    if zip.len() > MAX_ENTRIES {
        return Err(AppError::Invalid("backup contains too many entries".into()));
    }
    let staging = store.path(&format!("backups/.restore-{}", uuid::Uuid::new_v4()))?;
    fs::create_dir_all(&staging)?;
    let mut total = 0u64;
    for i in 0..zip.len() {
        let mut entry = zip.by_index(i)?;
        let Some(rel) = entry.enclosed_name() else {
            let _ = fs::remove_dir_all(&staging);
            return Err(AppError::Security("backup contains an unsafe path".into()));
        };
        if rel == Path::new(MANIFEST_ENTRY) {
            continue;
        }
        if entry.is_dir() {
            fs::create_dir_all(staging.join(rel))?;
            continue;
        }
        total += entry.size();
        if total > MAX_BACKUP_SIZE {
            let _ = fs::remove_dir_all(&staging);
            return Err(AppError::Invalid("backup expands beyond the 64 MB limit".into()));
        }
        let target = staging.join(rel);
        if let Some(parent) = target.parent() {
            fs::create_dir_all(parent)?;
        }
        let mut out = fs::File::create(&target)?;
        std::io::copy(&mut entry, &mut out)?;
    }
    Ok(staging)
}

pub fn restore(store: &Store, id: &str) -> AppResult<()> {
    let path = store.path(&backup_rel(id)?)?;
    if !path.is_file() {
        return Err(AppError::NotFound(format!("backup {id} does not exist")));
    }
    read_manifest(&path)?; // validate before touching anything
    let staging = extract_to(store, &path)?;
    let rollback = store.path(&format!("backups/.rollback-{}", uuid::Uuid::new_v4()))?;
    fs::create_dir_all(&rollback)?;

    let managed = ["settings.json", "plugins", "themes"];
    let mut moved: Vec<(PathBuf, PathBuf)> = Vec::new();
    let result = (|| -> AppResult<()> {
        for item in managed {
            // Only restore what the backup actually contains: an imported or
            // older archive must never silently erase the current config.
            let source = staging.join(item);
            if !source.exists() {
                continue;
            }
            let current = store.path(item)?;
            let saved = rollback.join(item);
            if current.exists() {
                fs::rename(&current, &saved)?;
                moved.push((saved, current));
            }
        }
        for item in managed {
            let source = staging.join(item);
            if source.is_dir() {
                crate::storage::copy_dir(&source, &store.path(item)?)?;
            } else if source.is_file() {
                fs::copy(&source, store.path(item)?)?;
            }
        }
        Ok(())
    })();

    match result {
        Ok(()) => {
            let _ = fs::remove_dir_all(&staging);
            let _ = fs::remove_dir_all(&rollback);
            crate::services::installer::build_runtime(store)?;
            Ok(())
        }
        Err(err) => {
            for (saved, original) in moved.iter().rev() {
                if original.exists() {
                    if original.is_dir() {
                        let _ = fs::remove_dir_all(original);
                    } else {
                        let _ = fs::remove_file(original);
                    }
                }
                let _ = fs::rename(saved, original);
            }
            let _ = fs::remove_dir_all(&staging);
            Err(err)
        }
    }
}

pub fn delete(store: &Store, id: &str) -> AppResult<Vec<BackupInfo>> {
    let path = store.path(&backup_rel(id)?)?;
    if !path.is_file() {
        return Err(AppError::NotFound(format!("backup {id} does not exist")));
    }
    fs::remove_file(path)?;
    list(store)
}

pub fn export(store: &Store, id: &str, destination: &Path) -> AppResult<()> {
    let path = store.path(&backup_rel(id)?)?;
    if !path.is_file() {
        return Err(AppError::NotFound(format!("backup {id} does not exist")));
    }
    if destination.parent().map(|p| !p.exists()).unwrap_or(true) {
        return Err(AppError::NotFound("destination folder does not exist".into()));
    }
    if destination.exists() {
        return Err(AppError::Conflict(format!("{} already exists", destination.display())));
    }
    fs::copy(path, destination)?;
    Ok(())
}

pub fn import(store: &Store, source: &Path) -> AppResult<BackupInfo> {
    if !source.is_file() {
        return Err(AppError::NotFound("backup file not found".into()));
    }
    if fs::metadata(source)?.len() > MAX_BACKUP_SIZE {
        return Err(AppError::Invalid("backup exceeds the 64 MB limit".into()));
    }
    let manifest = read_manifest(source)?;
    let id = format!("{}-{}", now_stamp(), &uuid::Uuid::new_v4().to_string()[..8]);
    let target = store.path(&backup_rel(&id)?)?;
    if let Some(parent) = target.parent() {
        fs::create_dir_all(parent)?;
    }
    fs::copy(source, &target)?;
    Ok(BackupInfo {
        id,
        name: manifest.name,
        created_at: manifest.created_at,
        size: fs::metadata(&target)?.len(),
        path: target.to_string_lossy().to_string(),
        app_version: manifest.app_version,
        includes: manifest.includes,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn creates_lists_and_restores() {
        let dir = tempfile::tempdir().unwrap();
        let store = Store::new(dir.path());
        store.write_text("settings.json", r##"{"appearance":{"accent":"#8B5CF6"}}"##).unwrap();
        store.write_text("themes/custom/theme.css", "body { color: red; }").unwrap();
        let info = create(&store, "Before update", "0.1.0").unwrap();
        assert_eq!(list(&store).unwrap().len(), 1);

        store.write_text("settings.json", "{}").unwrap();
        store.remove("themes/custom").unwrap();
        restore(&store, &info.id).unwrap();
        assert!(store.read_text("settings.json").unwrap().unwrap().contains("#8B5CF6"));
        assert!(store.path("themes/custom/theme.css").unwrap().is_file());
    }

    #[test]
    fn deletes_exports_and_imports() {
        let dir = tempfile::tempdir().unwrap();
        let store = Store::new(dir.path());
        store.write_text("settings.json", "{}").unwrap();
        let info = create(&store, "Checkpoint", "0.1.0").unwrap();
        let export_path = dir.path().join("exported.cnbackup");
        export(&store, &info.id, &export_path).unwrap();
        assert!(export_path.is_file());
        assert!(export(&store, &info.id, &export_path).is_err());
        let imported = import(&store, &export_path).unwrap();
        assert_eq!(imported.name, "Checkpoint");
        assert_eq!(list(&store).unwrap().len(), 2);
        delete(&store, &info.id).unwrap();
        assert_eq!(list(&store).unwrap().len(), 1);
    }

    #[test]
    fn rejects_invalid_archives_and_names() {
        let dir = tempfile::tempdir().unwrap();
        let store = Store::new(dir.path());
        assert!(create(&store, "   ", "0.1.0").is_err());
        let bogus = dir.path().join("bogus.cnbackup");
        fs::write(&bogus, b"not a zip").unwrap();
        assert!(import(&store, &bogus).is_err());
    }

    #[test]
    fn rejects_zip_slip() {
        let dir = tempfile::tempdir().unwrap();
        let store = Store::new(dir.path());
        let path = store.path("backups/evil.cnbackup").unwrap();
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        let file = fs::File::create(&path).unwrap();
        let mut zip = zip::ZipWriter::new(file);
        let options = zip::write::SimpleFileOptions::default();
        zip.start_file(MANIFEST_ENTRY, options).unwrap();
        let manifest = BackupManifest {
            schema: SCHEMA,
            app: "cosa-nostra".into(),
            app_version: "0.1.0".into(),
            name: "evil".into(),
            created_at: "now".into(),
            includes: vec![],
        };
        zip.write_all(&serde_json::to_vec(&manifest).unwrap()).unwrap();
        zip.start_file("../escape.txt", options).unwrap();
        zip.write_all(b"evil").unwrap();
        zip.finish().unwrap();
        let err = restore(&store, "evil").unwrap_err();
        assert!(matches!(err, AppError::Security(_)), "unexpected error: {err}");
        assert!(!dir.path().join("escape.txt").exists());
    }
}
