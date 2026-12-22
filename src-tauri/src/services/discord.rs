use crate::error::{AppError, AppResult};
use crate::models::DiscordInstallation;
use semver::Version;
use std::path::{Path, PathBuf};

/// Discord branches we know how to inspect. Detection is read-only.
const BRANCHES: [(&str, &str); 4] = [
    ("Discord", "Stable"),
    ("DiscordPTB", "PTB"),
    ("DiscordCanary", "Canary"),
    ("DiscordDevelopment", "Development"),
];

fn default_local_appdata() -> Option<PathBuf> {
    std::env::var_os("LOCALAPPDATA").map(PathBuf::from)
}

/// Detects Discord installations under a given `%LOCALAPPDATA%` equivalent.
/// Kept pure (no globals) so it is fully testable with temporary directories.
pub fn detect_in(local_appdata: &Path) -> Vec<DiscordInstallation> {
    let mut found = Vec::new();
    for (folder, branch) in BRANCHES {
        let branch_dir = local_appdata.join(folder);
        let Ok(entries) = std::fs::read_dir(&branch_dir) else { continue };
        let mut candidates: Vec<(Version, PathBuf)> = Vec::new();
        for entry in entries.flatten() {
            let name = entry.file_name().to_string_lossy().to_string();
            let Some(version_str) = name.strip_prefix("app-") else { continue };
            let Ok(version) = Version::parse(version_str) else { continue };
            let app_path = entry.path();
            if app_path.join("resources").is_dir() {
                candidates.push((version, app_path));
            }
        }
        candidates.sort_by(|a, b| b.0.cmp(&a.0));
        if let Some((version, app_path)) = candidates.into_iter().next() {
            let resources_path = app_path.join("resources");
            found.push(DiscordInstallation {
                id: folder.to_lowercase(),
                branch: branch.to_string(),
                version: version.to_string(),
                has_asar: resources_path.join("app.asar").is_file(),
                app_path: app_path.to_string_lossy().to_string(),
                resources_path: resources_path.to_string_lossy().to_string(),
            });
        }
    }
    found.sort_by(|a, b| a.branch.cmp(&b.branch));
    found
}

/// Detects installations using the real environment, plus an optional custom
/// path configured by the user (a Discord resources directory or app folder).
pub fn detect(custom_path: Option<&str>) -> Vec<DiscordInstallation> {
    let mut found = default_local_appdata()
        .map(|base| detect_in(&base))
        .unwrap_or_default();
    if let Some(custom) = custom_path.filter(|p| !p.trim().is_empty()) {
        if let Ok(install) = inspect_custom_path(Path::new(custom)) {
            if !found.iter().any(|i| i.resources_path.eq_ignore_ascii_case(&install.resources_path)) {
                found.push(install);
            }
        }
    }
    found
}

/// Accepts either `<...>/resources` or `<...>/app-<version>` or a Discord root
/// containing `app-*` folders.
pub fn inspect_custom_path(path: &Path) -> AppResult<DiscordInstallation> {
    if !path.exists() {
        return Err(AppError::NotFound(format!("path does not exist: {}", path.display())));
    }
    let resources = if path.file_name().map(|n| n.eq_ignore_ascii_case("resources")).unwrap_or(false) {
        path.to_path_buf()
    } else if path.join("resources").is_dir() {
        path.join("resources")
    } else if path.join("app.asar").is_file() {
        path.to_path_buf()
    } else {
        // Maybe a Discord root: pick the latest app-* folder.
        let mut best: Option<(Version, PathBuf)> = None;
        if let Ok(entries) = std::fs::read_dir(path) {
            for entry in entries.flatten() {
                let name = entry.file_name().to_string_lossy().to_string();
                if let Some(v) = name.strip_prefix("app-").and_then(|s| Version::parse(s).ok()) {
                    let resources = entry.path().join("resources");
                    if resources.is_dir() && best.as_ref().map(|(bv, _)| v > *bv).unwrap_or(true) {
                        best = Some((v, entry.path()));
                    }
                }
            }
        }
        best.map(|(_, p)| p.join("resources"))
            .ok_or_else(|| AppError::NotFound("no Discord installation found at this path".into()))?
    };
    let app_path = resources.parent().unwrap_or(&resources).to_path_buf();
    let version = app_path
        .file_name()
        .and_then(|n| n.to_string_lossy().strip_prefix("app-").map(str::to_string))
        .unwrap_or_else(|| "unknown".into());
    let branch = app_path
        .parent()
        .and_then(|p| p.file_name())
        .map(|n| n.to_string_lossy().to_string())
        .unwrap_or_else(|| "Custom".into());
    let id = format!("custom-{}", crate::security::sha256_bytes(resources.to_string_lossy().as_bytes())[..8].to_string());
    Ok(DiscordInstallation {
        id,
        branch,
        version,
        has_asar: resources.join("app.asar").is_file(),
        app_path: app_path.to_string_lossy().to_string(),
        resources_path: resources.to_string_lossy().to_string(),
    })
}

/// Verifies that a path really looks like a Discord resources directory before
/// any write operation. Prevents patching arbitrary folders.
pub fn validate_resources(resources: &Path) -> AppResult<PathBuf> {
    if !resources.is_dir() {
        return Err(AppError::NotFound("Discord resources directory not found".into()));
    }
    let asar = resources.join("app.asar");
    if !asar.is_file() {
        return Err(AppError::Unsupported(
            "This Discord installation has no app.asar (unsupported layout).".into(),
        ));
    }
    Ok(asar)
}

/// Picks the client COSA NOSTRA should focus on: the running one first, then
/// the user's selected installation, then the preferred channel.
pub fn choose_active<F>(
    installations: &[DiscordInstallation],
    mut running: F,
    selected: Option<&str>,
    preferred_channel: &str,
) -> Option<DiscordInstallation>
where
    F: FnMut(&DiscordInstallation) -> bool,
{
    if let Some(active) = installations.iter().find(|install| running(install)) {
        return Some(active.clone());
    }
    if let Some(selected) = selected {
        if let Some(found) = installations.iter().find(|install| install.id == selected) {
            return Some(found.clone());
        }
    }
    let target = match preferred_channel {
        "ptb" => "discordptb",
        "canary" => "discordcanary",
        _ => "discord",
    };
    installations
        .iter()
        .find(|install| install.id == target)
        .cloned()
        .or_else(|| installations.first().cloned())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    fn installation(id: &str, branch: &str) -> DiscordInstallation {
        DiscordInstallation {
            id: id.into(),
            branch: branch.into(),
            version: "1.0.0".into(),
            app_path: format!("C:/fake/{id}"),
            resources_path: format!("C:/fake/{id}/resources"),
            has_asar: true,
        }
    }

    #[test]
    fn prefers_the_running_client() {
        let installs = vec![installation("discord", "Stable"), installation("discordptb", "PTB"), installation("discordcanary", "Canary")];
        let active = choose_active(&installs, |i| i.id == "discordcanary", Some("discord"), "stable").unwrap();
        assert_eq!(active.id, "discordcanary");
    }

    #[test]
    fn falls_back_to_selection_then_channel() {
        let installs = vec![installation("discord", "Stable"), installation("discordptb", "PTB")];
        assert_eq!(choose_active(&installs, |_| false, Some("discordptb"), "stable").unwrap().id, "discordptb");
        assert_eq!(choose_active(&installs, |_| false, None, "ptb").unwrap().id, "discordptb");
        assert_eq!(choose_active(&installs, |_| false, None, "canary").unwrap().id, "discord");
        assert_eq!(choose_active(&[], |_| false, None, "stable"), None);
    }

    #[test]
    fn detects_latest_version_per_branch() {
        let dir = tempfile::tempdir().unwrap();
        let base = dir.path();
        for (branch, version) in [
            ("Discord", "1.0.9001"),
            ("Discord", "1.0.9002"),
            ("DiscordPTB", "1.0.1000"),
            ("DiscordCanary", "1.0.500"),
        ] {
            let resources = base.join(branch).join(format!("app-{version}")).join("resources");
            fs::create_dir_all(&resources).unwrap();
            fs::write(resources.join("app.asar"), b"fake").unwrap();
        }
        let found = detect_in(base);
        assert_eq!(found.len(), 3);
        let stable = found.iter().find(|i| i.branch == "Stable").unwrap();
        assert_eq!(stable.version, "1.0.9002");
        assert!(stable.has_asar);
        assert_eq!(found.iter().find(|i| i.branch == "PTB").unwrap().id, "discordptb");
        assert_eq!(found.iter().find(|i| i.branch == "Canary").unwrap().id, "discordcanary");
    }

    #[test]
    fn ignores_invalid_folders() {
        let dir = tempfile::tempdir().unwrap();
        fs::create_dir_all(dir.path().join("Discord").join("app-not-a-version").join("resources")).unwrap();
        fs::create_dir_all(dir.path().join("Discord").join("app-1.0.0")).unwrap(); // no resources
        assert!(detect_in(dir.path()).is_empty());
    }

    #[test]
    fn validates_custom_path() {
        let dir = tempfile::tempdir().unwrap();
        let resources = dir.path().join("Discord").join("app-1.2.3").join("resources");
        fs::create_dir_all(&resources).unwrap();
        fs::write(resources.join("app.asar"), b"fake").unwrap();
        let install = inspect_custom_path(&resources).unwrap();
        assert_eq!(install.version, "1.2.3");
        assert!(validate_resources(&resources).is_ok());
        assert!(inspect_custom_path(&dir.path().join("nope")).is_err());
    }
}
