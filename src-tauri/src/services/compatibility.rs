//! Client architecture detection and capability reporting.
//!
//! Detection is evidence-based and read-only. Compatibility is never asserted
//! as "supported" without a verified integration: Electron ASAR integration is
//! labelled partial (unit-tested, not live-validated) and Phoenix/Rust
//! integration is labelled untested until a real extension interface is found.

use crate::models::{Capability, ClientProfile, DiscordInstallation};
use crate::services::asar::AsarArchive;
use std::path::Path;

fn capability(id: &str, label: &str, status: &str, detail: impl Into<String>) -> Capability {
    Capability { id: id.into(), label: label.into(), status: status.into(), detail: detail.into() }
}

/// Looks for concrete architecture markers in an installation folder.
/// Returns `electron`, `phoenix` or `unknown` plus the evidence found.
pub fn detect_architecture(installation: &DiscordInstallation) -> (String, Vec<String>) {
    let resources = Path::new(&installation.resources_path);
    let app_path = Path::new(&installation.app_path);
    let mut electron: Vec<String> = Vec::new();
    let mut phoenix: Vec<String> = Vec::new();

    for marker in ["app.asar", "electron.asar"] {
        if resources.join(marker).is_file() {
            electron.push(format!("resources/{marker} is present"));
        }
    }
    if resources.join("app").is_dir() {
        electron.push("resources/app directory is present".into());
    }

    for base in [app_path, resources] {
        let Ok(entries) = std::fs::read_dir(base) else { continue };
        for entry in entries.flatten() {
            let name = entry.file_name().to_string_lossy().to_string();
            let lower = name.to_lowercase();
            for needle in ["phoenix", "gpui"] {
                if lower.contains(needle) {
                    phoenix.push(format!("file name contains '{needle}': {name}"));
                }
            }
        }
    }

    // Inspect the executable's ASCII strings (bounded read: never the whole file).
    if let Some(exe) = find_executable(app_path) {
        if let Some(found) = scan_executable(&exe) {
            phoenix.extend(found);
        }
    }

    let architecture = match (electron.is_empty(), phoenix.is_empty()) {
        (false, true) => "electron",
        (true, false) => "phoenix",
        (false, false) => "unknown", // contradictory markers: never guess
        (true, true) => "unknown",
    };
    let mut evidence = electron;
    evidence.extend(phoenix);
    if evidence.is_empty() {
        evidence.push("No conclusive architecture marker found (no app.asar, no Phoenix/GPUI marker).".into());
    } else if architecture == "unknown" {
        evidence.push("Conflicting markers: architecture cannot be asserted safely.".into());
    }
    (architecture.to_string(), evidence)
}

fn find_executable(app_path: &Path) -> Option<std::path::PathBuf> {    std::fs::read_dir(app_path)
        .ok()?
        .flatten()
        .map(|entry| entry.path())
        .find(|path| {
            path.is_file()
                && path.extension().map(|ext| ext.eq_ignore_ascii_case("exe")).unwrap_or(false)
        })
}

/// Scans at most 16 MB of the executable for Phoenix/GPUI markers.
fn scan_executable(path: &Path) -> Option<Vec<String>> {
    use std::io::Read;
    const LIMIT: u64 = 16 * 1024 * 1024;
    let file = std::fs::File::open(path).ok()?;
    let mut bytes = Vec::new();
    file.take(LIMIT).read_to_end(&mut bytes).ok()?;
    let lower = bytes.to_ascii_lowercase();
    let mut found = Vec::new();
    for needle in [b"gpui".as_slice(), b"phoenix".as_slice()] {
        if lower.windows(needle.len()).any(|window| window == needle) {
            found.push(format!(
                "executable {} contains the '{}' marker",
                path.file_name().unwrap_or_default().to_string_lossy(),
                String::from_utf8_lossy(needle)
            ));
        }
    }
    if found.is_empty() {
        None
    } else {
        Some(found)
    }
}

/// Extracts absolute `.asar` paths from quoted strings in a loader stub.
pub(crate) fn external_asar_paths(source: &str) -> Vec<String> {
    let mut out = Vec::new();
    let bytes = source.as_bytes();
    let mut i = 0;
    while i < bytes.len() {
        let quote = bytes[i];
        if quote == b'"' || quote == b'\'' {
            let start = i + 1;
            let mut end = start;
            while end < bytes.len() && bytes[end] != quote {
                end += 1;
            }
            if end < bytes.len() {
                let token = &source[start..end];
                let lower = token.to_lowercase();
                if lower.ends_with(".asar")
                    && (token.contains(":\\") || token.contains(":/") || token.starts_with('/'))
                {
                    out.push(token.to_string());
                }
            }
            i = end;
        }
        i += 1;
    }
    out
}

/// Detects another Discord client modification (Equicord, Vencord,
/// BetterDiscord or an external ASAR require) so COSA NOSTRA never overwrites it.
///
/// Only a real loader stub counts: a short main entry requiring an absolute
/// `.asar` path. Discord's own bundle legitimately mentions mod names in its
/// Sentry filters, which must not be reported as an installed mod.
pub fn detect_client_mod(resources: &Path) -> Option<String> {
    let bytes = std::fs::read(resources.join("app.asar")).ok()?;
    let archive = AsarArchive::parse(&bytes).ok()?;
    let entry = if archive.exists("package.json") {
        let pkg: serde_json::Value = serde_json::from_slice(archive.read_file("package.json").ok()?).ok()?;
        pkg.get("main")?.as_str()?.trim_start_matches("./").to_string()
    } else {
        "index.js".to_string()
    };
    let source = String::from_utf8_lossy(archive.read_file(&entry).ok()?).to_string();
    if source.len() > 16 * 1024 {
        return None;
    }
    for target in external_asar_paths(&source) {
        let lower = target.to_lowercase();
        if lower.contains("cosa-nostra") {
            continue; // our own deployment
        }
        if lower.contains("equicord") {
            return Some("Equicord".to_string());
        }
        if lower.contains("vencord") {
            return Some("Vencord".to_string());
        }
        if lower.contains("betterdiscord") {
            return Some("BetterDiscord".to_string());
        }
        return Some("an external client modification".to_string());
    }
    None
}

/// Builds the full compatibility profile for one installation.
pub fn evaluate(installation: &DiscordInstallation) -> ClientProfile {
    let (architecture, evidence) = detect_architecture(installation);
    let mut capabilities = Vec::new();

    capabilities.push(capability(
        "client-detection",
        "Discord client detection",
        "supported",
        format!("Discord {} {} detected at {}", installation.branch, installation.version, installation.resources_path),
    ));

    if let Some(existing) = detect_client_mod(Path::new(&installation.resources_path)) {
        capabilities.push(capability(
            "existing-client-mod",
            "Existing client modification",
            "unsupported",
            format!("{existing} is already installed. COSA NOSTRA refuses to overwrite another client mod; remove it first, or use the companion features."),
        ));
    }

    match architecture.as_str() {
        "electron" => {
            if installation.has_asar {
                capabilities.push(capability(
                    "asar-integration",
                    "COSA NOSTRA core (ASAR loader)",
                    "partial",
                    "Implemented and unit-tested on synthetic ASAR archives, including backup, verification and rollback. Not validated against a live Discord client.",
                ));
            } else {
                capabilities.push(capability(
                    "asar-integration",
                    "COSA NOSTRA core (ASAR loader)",
                    "unsupported",
                    "Electron was detected but resources/app.asar is missing, so the loader cannot be installed.",
                ));
            }
            capabilities.push(capability(
                "css-themes",
                "CSS themes",
                "partial",
                "Applied through Electron webContents when the core is installed. Live-client validation pending.",
            ));
            capabilities.push(capability(
                "dom-plugins",
                "DOM plugins",
                "partial",
                "Permission-gated plugin API. Plugins are trusted code, not a sandbox.",
            ));
        }
        "phoenix" => {
            capabilities.push(capability(
                "asar-integration",
                "COSA NOSTRA core (ASAR loader)",
                "unsupported",
                "Phoenix is a Rust/GPUI client: the Electron ASAR loader does not apply and must never be installed.",
            ));
            capabilities.push(capability(
                "css-themes",
                "CSS themes",
                "untested",
                "No verified public Phoenix extension interface is known to this build. Dedicated research is required before claiming support.",
            ));
            capabilities.push(capability(
                "dom-plugins",
                "DOM plugins",
                "untested",
                "Phoenix does not expose a verified web-renderer extension mechanism in this build.",
            ));
        }
        _ => {
            for (id, label) in [
                ("asar-integration", "COSA NOSTRA core (ASAR loader)"),
                ("css-themes", "CSS themes"),
                ("dom-plugins", "DOM plugins"),
            ] {
                capabilities.push(capability(
                    id,
                    label,
                    "untested",
                    "Client architecture could not be determined safely. No integration is attempted.",
                ));
            }
        }
    }

    capabilities.push(capability(
        "native-discord-settings",
        "Native Discord settings",
        "unsupported",
        "COSA NOSTRA does not modify Discord's internal settings, account data, credentials or authentication.",
    ));
    capabilities.push(capability(
        "companion-features",
        "Companion features (COSA NOSTRA)",
        "supported",
        "Plugin management, themes, customisation studio, backups, diagnostics and application settings work without touching Discord.",
    ));

    let overall = if architecture == "electron" && installation.has_asar {
        "partial"
    } else if architecture == "phoenix" {
        "untested"
    } else {
        "untested"
    };

    ClientProfile { installation: installation.clone(), architecture, evidence, overall: overall.into(), capabilities }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    fn installation(dir: &Path, resources: &Path) -> DiscordInstallation {
        DiscordInstallation {
            id: "discord".into(),
            branch: "Stable".into(),
            version: "1.0.9001".into(),
            app_path: dir.to_string_lossy().to_string(),
            resources_path: resources.to_string_lossy().to_string(),
            has_asar: resources.join("app.asar").is_file(),
        }
    }

    #[test]
    fn detects_electron_from_asar() {
        let dir = tempfile::tempdir().unwrap();
        let resources = dir.path().join("resources");
        fs::create_dir_all(&resources).unwrap();
        fs::write(resources.join("app.asar"), b"asar").unwrap();
        let install = installation(dir.path(), &resources);
        let (architecture, evidence) = detect_architecture(&install);
        assert_eq!(architecture, "electron");
        assert!(evidence.iter().any(|e| e.contains("app.asar")));
        let profile = evaluate(&install);
        assert_eq!(profile.overall, "partial");
        assert!(profile.capabilities.iter().any(|c| c.id == "asar-integration" && c.status == "partial"));
        assert!(profile.capabilities.iter().any(|c| c.id == "companion-features" && c.status == "supported"));
        assert!(profile.capabilities.iter().any(|c| c.id == "native-discord-settings" && c.status == "unsupported"));
    }

    #[test]
    fn detects_phoenix_markers_without_asar() {
        let dir = tempfile::tempdir().unwrap();
        let resources = dir.path().join("resources");
        fs::create_dir_all(&resources).unwrap();
        fs::write(dir.path().join("phoenix-runtime.dll"), b"fake").unwrap();
        let install = installation(dir.path(), &resources);
        let (architecture, evidence) = detect_architecture(&install);
        assert_eq!(architecture, "phoenix");
        assert!(evidence.iter().any(|e| e.contains("phoenix")));
        let profile = evaluate(&install);
        assert_eq!(profile.overall, "untested");
        assert!(profile.capabilities.iter().any(|c| c.id == "asar-integration" && c.status == "unsupported"));
        assert!(profile.capabilities.iter().any(|c| c.id == "css-themes" && c.status == "untested"));
        assert!(!profile.capabilities.iter().any(|c| c.id == "asar-integration" && c.status == "partial"));
    }

    #[test]
    fn distinguishes_real_mod_stubs_from_discord_strings() {
        use std::collections::BTreeMap as Map;
        let dir = tempfile::tempdir().unwrap();
        let resources = dir.path().join("resources");
        std::fs::create_dir_all(&resources).unwrap();

        let write = |entry: &[u8]| {
            let mut files = Map::new();
            files.insert("package.json".to_string(), br#"{"main":"index.js"}"#.to_vec());
            files.insert("index.js".to_string(), entry.to_vec());
            std::fs::write(resources.join("app.asar"), AsarArchive::from_files(files).to_bytes().unwrap()).unwrap();
        };

        // Discord's own bundle mentions mod names in Sentry filters.
        write(br#"ignoreErrors:["BetterDiscord","VencordPatcher"]"#);
        assert_eq!(detect_client_mod(&resources), None);

        // A real loader stub requiring an external asar is a modification.
        write(br#"require("C:\\Users\\x\\AppData\\Roaming\\Equicord\\equicord.asar")"#);
        assert_eq!(detect_client_mod(&resources).as_deref(), Some("Equicord"));

        // Our own stub must not be reported as a conflict.
        write(br#"require("C:\\Discord\\resources\\cosa-nostra.asar")"#);
        assert_eq!(detect_client_mod(&resources), None);
    }

    #[test]
    fn never_guesses_on_conflicting_or_empty_evidence() {        let dir = tempfile::tempdir().unwrap();
        let resources = dir.path().join("resources");
        fs::create_dir_all(&resources).unwrap();
        fs::write(resources.join("app.asar"), b"asar").unwrap();
        fs::write(resources.join("gpui-core.dll"), b"fake").unwrap();
        let install = installation(dir.path(), &resources);
        let (architecture, evidence) = detect_architecture(&install);
        assert_eq!(architecture, "unknown");
        assert!(evidence.iter().any(|e| e.contains("Conflicting")));
        assert!(evaluate(&install).capabilities.iter().all(|c| c.status != "partial"));
    }
}
