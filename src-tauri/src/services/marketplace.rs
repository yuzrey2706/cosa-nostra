use crate::error::{AppError, AppResult};
use crate::models::{MarketplaceCatalog, MarketplaceItem};
use crate::security::{sha256_bytes, validate_id};
use crate::services::{plugins, settings, themes};
use crate::storage::Store;
use chrono::Utc;
use std::io::Read;
use std::path::Path;

pub const LOCAL_CATALOG: &str = include_str!("../../resources/marketplace/catalog.json");
const MAX_DOWNLOAD: u64 = 10 * 1024 * 1024;
const MAX_EXTRACTED: u64 = 10 * 1024 * 1024;
const MAX_ENTRIES: usize = 100;

fn local_catalog() -> AppResult<MarketplaceCatalog> {
    let mut catalog: MarketplaceCatalog = serde_json::from_str(LOCAL_CATALOG)?;
    for item in &mut catalog.items {
        item.source = "local-sample".into();
    }
    Ok(catalog)
}

fn validate_item(item: &MarketplaceItem, remote: bool) -> AppResult<()> {
    validate_id(&item.id, "marketplace item")?;
    if !matches!(item.kind.as_str(), "plugin" | "theme") {
        return Err(AppError::Invalid(format!("unknown marketplace item kind: {}", item.kind)));
    }
    if item.name.trim().is_empty() || item.name.len() > 120 {
        return Err(AppError::Invalid("marketplace item has an invalid name".into()));
    }
    semver::Version::parse(&item.version)
        .map_err(|_| AppError::Invalid(format!("item {} has a non-semver version", item.id)))?;
    if remote {
        if let Some(url) = &item.download_url {
            if !url.starts_with("https://") {
                return Err(AppError::Security(format!("item {} uses a non-HTTPS download URL", item.id)));
            }
        }
        if item.sha256.as_deref().map(|h| h.len() != 64).unwrap_or(true) {
            return Err(AppError::Security(format!(
                "item {} has no valid SHA-256 integrity hash",
                item.id
            )));
        }
    }
    for permission in &item.permissions {
        if !plugins::ALLOWED_PERMISSIONS.contains(&permission.as_str()) {
            return Err(AppError::Security(format!(
                "item {} requests a forbidden permission: {permission}",
                item.id
            )));
        }
    }
    Ok(())
}

pub fn catalog(store: &Store) -> AppResult<MarketplaceCatalog> {
    let current = settings::load(store)?;
    let url = current.marketplace.url.trim();
    if url.is_empty() {
        return local_catalog();
    }
    if !url.starts_with("https://") && !url.starts_with("http://localhost") && !url.starts_with("http://127.0.0.1") {
        return Err(AppError::Security("marketplace URL must use HTTPS".into()));
    }
    let response = ureq::get(url)
        .timeout(std::time::Duration::from_secs(20))
        .call()
        .map_err(|e| AppError::Network(format!("marketplace unreachable: {e}")))?;
    let text = response
        .into_string()
        .map_err(|e| AppError::Network(format!("cannot read marketplace response: {e}")))?;
    if text.len() > 4 * 1024 * 1024 {
        return Err(AppError::Invalid("marketplace response is too large".into()));
    }
    let mut catalog: MarketplaceCatalog = serde_json::from_str(&text)?;
    if catalog.schema != 1 {
        return Err(AppError::Unsupported(format!("unsupported marketplace schema: {}", catalog.schema)));
    }
    for item in &mut catalog.items {
        item.source = "remote".into();
        validate_item(item, true)?;
    }
    Ok(catalog)
}

fn download_verified(url: &str, expected_sha: &str) -> AppResult<Vec<u8>> {
    if !url.starts_with("https://") {
        return Err(AppError::Security("downloads must use HTTPS".into()));
    }
    let response = ureq::get(url)
        .timeout(std::time::Duration::from_secs(60))
        .call()
        .map_err(|e| AppError::Network(format!("download failed: {e}")))?;
    let mut bytes = Vec::new();
    response
        .into_reader()
        .take(MAX_DOWNLOAD + 1)
        .read_to_end(&mut bytes)
        .map_err(|e| AppError::Network(format!("download failed: {e}")))?;
    if bytes.len() as u64 > MAX_DOWNLOAD {
        return Err(AppError::Invalid("download exceeds the 10 MB limit".into()));
    }
    let hash = sha256_bytes(&bytes);
    if hash != expected_sha.to_lowercase() {
        return Err(AppError::Security("Downloaded file failed integrity verification.".into()));
    }
    Ok(bytes)
}

/// Extracts a marketplace package with zip-slip and size protections.
fn extract_package(bytes: &[u8], dest: &Path) -> AppResult<Vec<std::path::PathBuf>> {
    let reader = std::io::Cursor::new(bytes);
    let mut zip = zip::ZipArchive::new(reader)?;
    if zip.len() > MAX_ENTRIES {
        return Err(AppError::Invalid("package contains too many files".into()));
    }
    std::fs::create_dir_all(dest)?;
    let mut written = Vec::new();
    let mut total = 0u64;
    for i in 0..zip.len() {
        let mut entry = zip.by_index(i)?;
        let Some(rel) = entry.enclosed_name() else {
            return Err(AppError::Security("package contains an unsafe path".into()));
        };
        if entry.is_dir() {
            std::fs::create_dir_all(dest.join(&rel))?;
            continue;
        }
        total += entry.size();
        if total > MAX_EXTRACTED {
            return Err(AppError::Invalid("package expands beyond the 10 MB limit".into()));
        }
        let target = dest.join(&rel);
        if let Some(parent) = target.parent() {
            std::fs::create_dir_all(parent)?;
        }
        let mut out = std::fs::File::create(&target)?;
        std::io::copy(&mut entry, &mut out)?;
        written.push(target);
    }
    Ok(written)
}

pub fn install(store: &Store, item_id: &str, app_version: &str) -> AppResult<String> {
    validate_id(item_id, "marketplace item")?;
    let catalog = catalog(store)?;
    let item = catalog
        .items
        .iter()
        .find(|i| i.id == item_id)
        .ok_or_else(|| AppError::NotFound(format!("marketplace item {item_id} does not exist")))?;
    if item.source == "local-sample" {
        return Err(AppError::Unsupported(
            "This is a development sample from the local catalog, not a real published item. Configure a marketplace URL in Settings to install real content."
                .into(),
        ));
    }
    let url = item
        .download_url
        .as_deref()
        .ok_or_else(|| AppError::Invalid("item has no download URL".into()))?;
    let sha = item
        .sha256
        .as_deref()
        .ok_or_else(|| AppError::Security("item has no integrity hash".into()))?;
    let bytes = download_verified(url, sha)?;
    let staging = store.path(&format!("marketplace/.staging-{}", uuid::Uuid::new_v4()))?;
    let result = (|| -> AppResult<String> {
        extract_package(&bytes, &staging)?;
        match item.kind.as_str() {
            "plugin" => {
                let installed = plugins::install_from_dir(store, &staging, "marketplace", app_version)?;
                Ok(format!("Plugin {} {} installed.", installed.manifest.name, installed.manifest.version))
            }
            "theme" => {
                let css_path = staging.join("theme.css");
                let css = std::fs::read_to_string(&css_path)
                    .map_err(|_| AppError::Invalid("theme package has no theme.css".into()))?;
                let installed = themes::create(store, &item.name, &item.author, &item.description, &css)?;
                Ok(format!("Theme {} installed.", installed.meta.name))
            }
            other => Err(AppError::Invalid(format!("unknown item kind: {other}"))),
        }
    })();
    let _ = std::fs::remove_dir_all(&staging);
    crate::services::installer::build_runtime(store)?;
    result
}

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MarketplaceReport {
    pub item_id: String,
    pub reason: String,
    pub created_at: String,
}

pub fn report(store: &Store, item_id: &str, reason: &str) -> AppResult<()> {
    validate_id(item_id, "marketplace item")?;
    let reason = reason.trim();
    if reason.len() < 3 || reason.len() > 1000 {
        return Err(AppError::Invalid("report reason must be 3-1000 characters".into()));
    }
    let mut reports: Vec<MarketplaceReport> = store.read_json("marketplace/reports.json")?.unwrap_or_default();
    reports.push(MarketplaceReport {
        item_id: item_id.to_string(),
        reason: reason.to_string(),
        created_at: Utc::now().to_rfc3339(),
    });
    store.write_json("marketplace/reports.json", &reports)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn local_catalog_is_explicitly_sample_content() {
        let dir = tempfile::tempdir().unwrap();
        let store = Store::new(dir.path());
        let catalog = catalog(&store).unwrap();
        assert!(!catalog.items.is_empty());
        assert!(catalog.items.iter().all(|i| i.source == "local-sample"));
        for item in &catalog.items {
            assert!(validate_item(item, false).is_ok(), "{}", item.id);
            assert!(validate_item(item, true).is_err(), "samples must not be installable as remote");
        }
    }

    #[test]
    fn sample_items_cannot_be_installed() {
        let dir = tempfile::tempdir().unwrap();
        let store = Store::new(dir.path());
        assert!(install(&store, "sample-glass-panels", "0.1.0").is_err());
    }

    #[test]
    fn records_reports() {
        let dir = tempfile::tempdir().unwrap();
        let store = Store::new(dir.path());
        report(&store, "sample-glass-panels", "Broken preview").unwrap();
        let reports: Vec<MarketplaceReport> = store.read_json("marketplace/reports.json").unwrap().unwrap();
        assert_eq!(reports.len(), 1);
        assert!(report(&store, "sample-glass-panels", "x").is_err());
    }
}
