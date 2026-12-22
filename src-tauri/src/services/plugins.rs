use crate::error::{AppError, AppResult};
use crate::models::{InstalledPlugin, PluginManifest};
use crate::security::{sha256_file, validate_id};
use crate::storage::Store;
use chrono::Utc;
use semver::Version;
use std::fs;
use std::path::{Path, PathBuf};

pub const REGISTRY: &str = "plugins/installed.json";
pub const MAX_FILE_SIZE: u64 = 512 * 1024;
pub const MAX_PLUGIN_SIZE: u64 = 2 * 1024 * 1024;
pub const MAX_FILES: usize = 50;

pub const ALLOWED_PERMISSIONS: [&str; 4] = ["ui.css", "ui.dom", "notifications", "settings.read"];
pub const CATEGORIES: [&str; 7] = [
    "interface",
    "appearance",
    "accessibility",
    "productivity",
    "utilities",
    "notifications",
    "quality-of-life",
];

pub fn list(store: &Store) -> AppResult<Vec<InstalledPlugin>> {
    let mut plugins: Vec<InstalledPlugin> = store.read_json(REGISTRY)?.unwrap_or_default();
    for plugin in &mut plugins {
        let index = store.path(&format!("plugins/{}/index.js", plugin.manifest.id))?;
        plugin.integrity_ok = index.is_file()
            && sha256_file(&index).map(|hash| hash == plugin.integrity).unwrap_or(false);
    }
    plugins.sort_by(|a, b| a.manifest.name.to_lowercase().cmp(&b.manifest.name.to_lowercase()));
    Ok(plugins)
}

pub fn validate_manifest(manifest: &PluginManifest, app_version: &str) -> AppResult<()> {
    validate_id(&manifest.id, "plugin")?;
    if manifest.name.trim().is_empty() || manifest.name.len() > 80 {
        return Err(AppError::Invalid("plugin name must be 1-80 characters".into()));
    }
    if manifest.author.trim().is_empty() || manifest.author.len() > 80 {
        return Err(AppError::Invalid("plugin author must be 1-80 characters".into()));
    }
    if manifest.description.len() > 500 {
        return Err(AppError::Invalid("plugin description is too long (max 500)".into()));
    }
    Version::parse(&manifest.version)
        .map_err(|_| AppError::Invalid(format!("plugin version is not semver: {}", manifest.version)))?;
    if !CATEGORIES.contains(&manifest.category.as_str()) {
        return Err(AppError::Invalid(format!("unknown plugin category: {}", manifest.category)));
    }
    for permission in &manifest.permissions {
        if !ALLOWED_PERMISSIONS.contains(&permission.as_str()) {
            return Err(AppError::Security(format!(
                "plugin requests an unknown or forbidden permission: {permission}"
            )));
        }
    }
    if let Some(min) = &manifest.min_app_version {
        let min = Version::parse(min)
            .map_err(|_| AppError::Invalid("minAppVersion is not semver".into()))?;
        let current = Version::parse(app_version)
            .map_err(|_| AppError::Invalid("application version is not semver".into()))?;
        if current < min {
            return Err(AppError::Unsupported(format!(
                "plugin requires COSA NOSTRA {min} or newer (current {current})"
            )));
        }
    }
    Ok(())
}

fn collect_plugin_files(dir: &Path) -> AppResult<Vec<PathBuf>> {
    let mut files = Vec::new();
    let mut total = 0u64;
    for entry in walkdir::WalkDir::new(dir).follow_links(false) {
        let entry = entry.map_err(|e| AppError::Io(std::io::Error::other(e)))?;
        if entry.file_type().is_symlink() {
            return Err(AppError::Security("plugin packages may not contain symlinks".into()));
        }
        if entry.file_type().is_file() {
            let rel = entry.path().strip_prefix(dir).unwrap_or(entry.path());
            let name = rel.to_string_lossy();
            if name.starts_with("..") || rel.is_absolute() {
                return Err(AppError::Security("plugin package contains an unsafe path".into()));
            }
            let size = entry.metadata().map_err(|e| AppError::Io(std::io::Error::other(e)))?.len();
            if size > MAX_FILE_SIZE {
                return Err(AppError::Invalid(format!("plugin file {name} exceeds 512 KB")));
            }
            total += size;
            if total > MAX_PLUGIN_SIZE {
                return Err(AppError::Invalid("plugin package exceeds 2 MB".into()));
            }
            files.push(entry.path().to_path_buf());
        }
    }
    if files.len() > MAX_FILES {
        return Err(AppError::Invalid(format!("plugin package has more than {MAX_FILES} files")));
    }
    Ok(files)
}

/// Reads and validates a plugin package without installing it. Used to show
/// permissions to the user before they consent.
pub fn inspect(source: &Path, app_version: &str) -> AppResult<PluginManifest> {
    if !source.is_dir() {
        return Err(AppError::NotFound("plugin folder not found".into()));
    }
    let manifest_bytes = fs::read(source.join("manifest.json"))
        .map_err(|_| AppError::NotFound("plugin has no manifest.json".into()))?;
    if manifest_bytes.len() > MAX_FILE_SIZE as usize {
        return Err(AppError::Invalid("manifest.json is too large".into()));
    }
    let manifest: PluginManifest = serde_json::from_slice(&manifest_bytes)?;
    validate_manifest(&manifest, app_version)?;
    if !source.join("index.js").is_file() {
        return Err(AppError::NotFound("plugin has no index.js entry point".into()));
    }
    collect_plugin_files(source)?;
    Ok(manifest)
}

/// Installs (or updates) a plugin from a local directory containing
/// `manifest.json` and `index.js`. The directory is validated and copied into
/// the managed data directory; nothing outside it is touched.
pub fn install_from_dir(
    store: &Store,
    source: &Path,
    source_label: &str,
    app_version: &str,
) -> AppResult<InstalledPlugin> {
    let manifest = inspect(source, app_version)?;
    let files = collect_plugin_files(source)?;

    store.ensure()?;
    let mut registry: Vec<InstalledPlugin> = store.read_json(REGISTRY)?.unwrap_or_default();
    let existing = registry.iter().position(|p| p.manifest.id == manifest.id);

    let staging = store.path(&format!("plugins/.staging-{}", uuid::Uuid::new_v4()))?;
    let target = store.path(&format!("plugins/{}", manifest.id))?;
    if let Some(parent) = staging.parent() {
        fs::create_dir_all(parent)?;
    }
    for file in &files {
        let rel = file.strip_prefix(source).unwrap();
        let dest = staging.join(rel);
        if let Some(parent) = dest.parent() {
            fs::create_dir_all(parent)?;
        }
        fs::copy(file, &dest)?;
    }

    // Replace the previous version only after the staging copy succeeded.
    if target.exists() {
        fs::remove_dir_all(&target)?;
    }
    fs::rename(&staging, &target)?;

    let integrity = sha256_file(&target.join("index.js"))?;
    let size = crate::storage::dir_size(&target);
    let installed = InstalledPlugin {
        manifest,
        enabled: true,
        installed_at: Utc::now().to_rfc3339(),
        integrity,
        integrity_ok: true,
        source: source_label.to_string(),
        size,
    };
    match existing {
        Some(position) => registry[position] = installed.clone(),
        None => registry.push(installed.clone()),
    }
    store.write_json(REGISTRY, &registry)?;
    Ok(installed)
}

pub fn set_enabled(store: &Store, id: &str, enabled: bool) -> AppResult<Vec<InstalledPlugin>> {
    validate_id(id, "plugin")?;
    let mut registry: Vec<InstalledPlugin> = store.read_json(REGISTRY)?.unwrap_or_default();
    let plugin = registry
        .iter_mut()
        .find(|p| p.manifest.id == id)
        .ok_or_else(|| AppError::NotFound(format!("plugin {id} is not installed")))?;
    plugin.enabled = enabled;
    store.write_json(REGISTRY, &registry)?;
    list(store)
}

pub fn uninstall(store: &Store, id: &str) -> AppResult<Vec<InstalledPlugin>> {
    validate_id(id, "plugin")?;
    let mut registry: Vec<InstalledPlugin> = store.read_json(REGISTRY)?.unwrap_or_default();
    let before = registry.len();
    registry.retain(|p| p.manifest.id != id);
    if registry.len() == before {
        return Err(AppError::NotFound(format!("plugin {id} is not installed")));
    }
    store.remove(&format!("plugins/{id}"))?;
    store.write_json(REGISTRY, &registry)?;
    list(store)
}

/// Returns the source of an enabled, integrity-checked plugin for the runtime.
pub fn load_code(store: &Store, plugin: &InstalledPlugin) -> AppResult<String> {
    let index = store.path(&format!("plugins/{}/index.js", plugin.manifest.id))?;
    let hash = sha256_file(&index)?;
    if hash != plugin.integrity {
        return Err(AppError::Security(format!(
            "plugin {} was modified after installation; refusing to load it",
            plugin.manifest.id
        )));
    }
    Ok(fs::read_to_string(index)?)
}

pub fn enabled_plugins(store: &Store) -> AppResult<Vec<(InstalledPlugin, String)>> {
    let mut out = Vec::new();
    for plugin in list(store)?.into_iter().filter(|p| p.enabled) {
        if !plugin.integrity_ok {
            log::warn!("skipping plugin {}: integrity mismatch", plugin.manifest.id);
            continue;
        }
        let code = load_code(store, &plugin)?;
        out.push((plugin, code));
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn write_plugin(dir: &Path, id: &str, permission: &str) {
        fs::create_dir_all(dir).unwrap();
        fs::write(
            dir.join("manifest.json"),
            serde_json::json!({
                "id": id, "name": "Test plugin", "version": "1.0.0", "author": "Tests",
                "description": "A plugin", "category": "utilities", "permissions": [permission]
            })
            .to_string(),
        )
        .unwrap();
        fs::write(dir.join("index.js"), "module.exports = {};").unwrap();
    }

    #[test]
    fn installs_toggles_and_removes() {
        let data = tempfile::tempdir().unwrap();
        let src = tempfile::tempdir().unwrap();
        write_plugin(src.path(), "test-plugin", "ui.css");
        let store = Store::new(data.path());
        let installed = install_from_dir(&store, src.path(), "local", "0.1.0").unwrap();
        assert!(installed.enabled);
        assert!(installed.integrity_ok);
        assert_eq!(list(&store).unwrap().len(), 1);

        set_enabled(&store, "test-plugin", false).unwrap();
        assert!(!list(&store).unwrap()[0].enabled);

        uninstall(&store, "test-plugin").unwrap();
        assert!(list(&store).unwrap().is_empty());
    }

    #[test]
    fn rejects_forbidden_permission_and_traversal() {
        let data = tempfile::tempdir().unwrap();
        let src = tempfile::tempdir().unwrap();
        write_plugin(src.path(), "evil", "node");
        let store = Store::new(data.path());
        let err = install_from_dir(&store, src.path(), "local", "0.1.0").unwrap_err();
        assert!(matches!(err, AppError::Security(_)));

        write_plugin(src.path(), "../evil", "ui.css");
        assert!(install_from_dir(&store, src.path(), "local", "0.1.0").is_err());
    }

    #[test]
    fn detects_tampering() {
        let data = tempfile::tempdir().unwrap();
        let src = tempfile::tempdir().unwrap();
        write_plugin(src.path(), "tamper", "ui.css");
        let store = Store::new(data.path());
        install_from_dir(&store, src.path(), "local", "0.1.0").unwrap();
        fs::write(store.path("plugins/tamper/index.js").unwrap(), "evil").unwrap();
        let plugins = list(&store).unwrap();
        assert!(!plugins[0].integrity_ok);
        assert!(enabled_plugins(&store).unwrap().is_empty());
    }

    #[test]
    fn validates_min_app_version() {
        let mut manifest: PluginManifest = serde_json::from_value(serde_json::json!({
            "id": "future", "name": "Future", "version": "1.0.0", "author": "x",
            "description": "", "category": "interface", "permissions": [],
            "minAppVersion": "9.0.0"
        }))
        .unwrap();
        assert!(validate_manifest(&manifest, "0.1.0").is_err());
        manifest.min_app_version = Some("0.0.1".into());
        assert!(validate_manifest(&manifest, "0.1.0").is_ok());
    }
}
