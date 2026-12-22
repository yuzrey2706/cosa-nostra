use crate::error::{AppError, AppResult};
use crate::models::{UpdateFeed, UpdateStatus};
use crate::services::settings;
use crate::storage::Store;
use semver::Version;
use std::io::Read;
use std::path::PathBuf;

const MAX_UPDATE_SIZE: u64 = 300 * 1024 * 1024;

fn https_only(url: &str) -> AppResult<()> {
    if url.starts_with("https://") || url.starts_with("http://localhost") || url.starts_with("http://127.0.0.1") {
        Ok(())
    } else {
        Err(AppError::Security("update URLs must use HTTPS".into()))
    }
}

pub fn evaluate(feed: &UpdateFeed, current_version: &str) -> AppResult<UpdateStatus> {
    let current = Version::parse(current_version)
        .map_err(|_| AppError::Invalid("current application version is not semver".into()))?;
    let latest = Version::parse(&feed.version)
        .map_err(|_| AppError::Invalid("update feed version is not semver".into()))?;
    https_only(&feed.url)?;
    if feed.sha256.len() != 64 || !feed.sha256.chars().all(|c| c.is_ascii_hexdigit()) {
        return Err(AppError::Invalid("update feed has an invalid SHA-256".into()));
    }
    let available = latest > current;
    Ok(UpdateStatus {
        state: if available { "available".into() } else { "up-to-date".into() },
        current_version: current.to_string(),
        latest_version: Some(latest.to_string()),
        notes: Some(feed.notes.clone()),
        download_url: Some(feed.url.clone()),
        sha256: Some(feed.sha256.to_lowercase()),
        verified: false,
        message: if available {
            format!("COSA NOSTRA {latest} is available (current {current}). The installer will be verified by SHA-256 before download completes.")
        } else {
            format!("COSA NOSTRA is up to date ({current}).")
        },
    })
}

/// Maps a GitHub "latest release" payload to an update status.
pub fn evaluate_github_release(release: &serde_json::Value, current_version: &str) -> AppResult<UpdateStatus> {
    let tag = release
        .get("tag_name")
        .and_then(|value| value.as_str())
        .ok_or_else(|| AppError::Invalid("GitHub release has no tag".into()))?;
    let current = Version::parse(current_version)
        .map_err(|_| AppError::Invalid("current application version is not semver".into()))?;
    let latest = Version::parse(tag.trim_start_matches('v'))
        .map_err(|_| AppError::Invalid(format!("GitHub release tag is not semver: {tag}")))?;
    let notes = release.get("body").and_then(|value| value.as_str()).unwrap_or("").trim().to_string();
    let asset = release
        .get("assets")
        .and_then(|value| value.as_array())
        .and_then(|assets| {
            assets.iter().find(|asset| {
                let name = asset.get("name").and_then(|n| n.as_str()).unwrap_or("").to_lowercase();
                name.ends_with(".exe") || name.ends_with(".msi")
            })
        });
    let download_url = asset
        .and_then(|asset| asset.get("browser_download_url"))
        .and_then(|value| value.as_str())
        .map(str::to_string);
    if let Some(url) = &download_url {
        https_only(url)?;
    }
    let sha256 = asset
        .and_then(|asset| asset.get("digest"))
        .and_then(|value| value.as_str())
        .and_then(|digest| digest.strip_prefix("sha256:"))
        .map(|hash| hash.to_lowercase());
    let available = latest > current;
    Ok(UpdateStatus {
        state: if available { "available".into() } else { "up-to-date".into() },
        current_version: current.to_string(),
        latest_version: Some(latest.to_string()),
        notes: if notes.is_empty() { None } else { Some(notes) },
        download_url,
        sha256: sha256.clone(),
        verified: false,
        message: if !available {
            format!("COSA NOSTRA is up to date ({current}).")
        } else if sha256.is_some() {
            format!("COSA NOSTRA {latest} is available on GitHub (current {current}).")
        } else {
            format!("COSA NOSTRA {latest} is available on GitHub (current {current}), but this release publishes no SHA-256 digest: the download stays disabled.")
        },
    })
}

fn fetch_github_release(repo: &str) -> AppResult<serde_json::Value> {
    let url = format!("https://api.github.com/repos/{repo}/releases/latest");
    let response = ureq::get(&url)
        .set("User-Agent", "COSA-NOSTRA")
        .set("Accept", "application/vnd.github+json")
        .timeout(std::time::Duration::from_secs(20))
        .call()
        .map_err(|e| AppError::Network(format!("GitHub unreachable for {repo}: {e}")))?;
    let text = response
        .into_string()
        .map_err(|e| AppError::Network(format!("cannot read GitHub response: {e}")))?;
    if text.len() > 2 * 1024 * 1024 {
        return Err(AppError::Invalid("GitHub response is too large".into()));
    }
    Ok(serde_json::from_str(&text)?)
}

fn fetch_feed(url: &str) -> AppResult<UpdateFeed> {
    https_only(url)?;
    let response = ureq::get(url)
        .timeout(std::time::Duration::from_secs(20))
        .call()
        .map_err(|e| AppError::Network(format!("update feed unreachable: {e}")))?;
    let text = response
        .into_string()
        .map_err(|e| AppError::Network(format!("cannot read update feed: {e}")))?;
    if text.len() > 1024 * 1024 {
        return Err(AppError::Invalid("update feed response is too large".into()));
    }
    let feed: UpdateFeed = serde_json::from_str(&text)?;
    Ok(feed)
}

pub fn check(store: &Store, current_version: &str) -> AppResult<UpdateStatus> {
    let current = settings::load(store)?;
    let repo = current.updates.github_repo.trim();
    if !repo.is_empty() {
        return evaluate_github_release(&fetch_github_release(repo)?, current_version);
    }
    let url = current.updates.feed_url.trim();
    if url.is_empty() {
        return Ok(UpdateStatus {
            state: "not-configured".into(),
            current_version: current_version.into(),
            latest_version: None,
            notes: None,
            download_url: None,
            sha256: None,
            verified: false,
            message: "No update source is configured. Enter your GitHub repository (owner/repo) or an update feed URL. COSA NOSTRA never invents update information.".into(),
        });
    }
    let feed = fetch_feed(url)?;
    let mut status = evaluate(&feed, current_version)?;
    if feed.signature.is_some() {
        status.message.push_str(" A signature is published, but signature verification is not implemented in this build: only the SHA-256 is verified.");
    }
    Ok(status)
}

#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DownloadedUpdate {
    pub path: String,
    pub sha256: String,
    pub signature_present: bool,
    pub signature_verified: bool,
    pub message: String,
}

/// Downloads the update and verifies its SHA-256. It never executes or
/// installs the file: the user runs the signed Windows installer explicitly.
pub fn download(store: &Store, current_version: &str) -> AppResult<DownloadedUpdate> {
    let status = check(store, current_version)?;
    if status.state != "available" {
        return Err(AppError::Conflict(status.message));
    }
    let url = status
        .download_url
        .clone()
        .ok_or_else(|| AppError::Invalid("update has no download URL".into()))?;
    let expected_hash = status.sha256.clone().ok_or_else(|| {
        AppError::Security("No SHA-256 is published for this update; refusing an unverified download.".into())
    })?;
    let response = ureq::get(&url)
        .timeout(std::time::Duration::from_secs(120))
        .call()
        .map_err(|e| AppError::Network(format!("update download failed: {e}")))?;
    let mut bytes = Vec::new();
    response
        .into_reader()
        .take(MAX_UPDATE_SIZE + 1)
        .read_to_end(&mut bytes)
        .map_err(|e| AppError::Network(format!("update download failed: {e}")))?;
    if bytes.len() as u64 > MAX_UPDATE_SIZE {
        return Err(AppError::Invalid("update exceeds the size limit".into()));
    }
    let hash = crate::security::sha256_bytes(&bytes);
    if hash != expected_hash {
        return Err(AppError::Security("Downloaded update failed SHA-256 verification.".into()));
    }
    let filename = url
        .rsplit('/')
        .next()
        .filter(|s| !s.is_empty() && s.len() < 120)
        .map(|s| s.chars().map(|c| if c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | '_') { c } else { '_' }).collect::<String>())
        .unwrap_or_else(|| "COSA-NOSTRA-update.bin".into());
    let relative = format!("updates/{filename}");
    let path: PathBuf = store.path(&relative)?;
    store.write_text(&relative, "")?; // ensure parent
    std::fs::write(&path, &bytes)?;
    Ok(DownloadedUpdate {
        path: path.to_string_lossy().to_string(),
        sha256: hash,
        signature_present: false,
        signature_verified: false,
        message: "Download verified by SHA-256. Run the installer manually; COSA NOSTRA does not self-install unverified binaries.".into(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn feed() -> UpdateFeed {
        UpdateFeed {
            version: "0.2.0".into(),
            notes: "Release notes".into(),
            url: "https://example.com/COSA-NOSTRA_0.2.0_x64-setup.exe".into(),
            sha256: "a".repeat(64),
            signature: None,
        }
    }

    #[test]
    fn evaluates_versions() {
        let status = evaluate(&feed(), "0.1.0").unwrap();
        assert_eq!(status.state, "available");
        assert!(status.message.contains("0.2.0"));
        let status = evaluate(&feed(), "0.2.0").unwrap();
        assert_eq!(status.state, "up-to-date");
        let status = evaluate(&feed(), "0.3.0").unwrap();
        assert_eq!(status.state, "up-to-date");
    }

    #[test]
    fn evaluates_github_releases() {
        let release = serde_json::json!({
            "tag_name": "v0.2.0",
            "body": "Release notes",
            "html_url": "https://github.com/x/y/releases/tag/v0.2.0",
            "assets": [{
                "name": "COSA NOSTRA_0.2.0_x64-setup.exe",
                "browser_download_url": "https://github.com/x/y/releases/download/v0.2.0/setup.exe",
                "digest": "sha256:ABCDEF"
            }]
        });
        let status = evaluate_github_release(&release, "0.1.0").unwrap();
        assert_eq!(status.state, "available");
        assert_eq!(status.latest_version.as_deref(), Some("0.2.0"));
        assert_eq!(status.sha256.as_deref(), Some("abcdef"));
        assert!(status.download_url.unwrap().ends_with("setup.exe"));
        assert_eq!(evaluate_github_release(&release, "0.2.0").unwrap().state, "up-to-date");

        let no_digest = serde_json::json!({
            "tag_name": "v0.2.0",
            "assets": [{ "name": "x.exe", "browser_download_url": "https://github.com/x/y/x.exe" }]
        });
        assert!(evaluate_github_release(&no_digest, "0.1.0").unwrap().sha256.is_none());
        assert!(evaluate_github_release(&serde_json::json!({ "tag_name": "nightly" }), "0.1.0").is_err());
    }

    #[test]
    fn rejects_unsafe_feed() {
        let mut bad = feed();
        bad.url = "http://example.com/setup.exe".into();
        assert!(evaluate(&bad, "0.1.0").is_err());
        let mut bad = feed();
        bad.sha256 = "not-a-hash".into();
        assert!(evaluate(&bad, "0.1.0").is_err());
        let mut bad = feed();
        bad.version = "latest".into();
        assert!(evaluate(&bad, "0.1.0").is_err());
    }

    #[test]
    fn not_configured_without_feed() {
        let dir = tempfile::tempdir().unwrap();
        let store = Store::new(dir.path());
        let status = check(&store, "0.1.0").unwrap();
        assert_eq!(status.state, "not-configured");
        assert!(download(&store, "0.1.0").is_err());
    }
}
