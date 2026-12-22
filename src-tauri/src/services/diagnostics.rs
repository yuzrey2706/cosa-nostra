use crate::error::{AppError, AppResult};
use crate::models::{DiagnosticCheck, DiagnosticReport};
use crate::services::{backups, discord, installer, plugins, settings, themes, updates};
use crate::storage::Store;
use chrono::Utc;
use fs2::available_space;
use std::collections::BTreeMap;
use std::path::Path;

fn check(
    checks: &mut Vec<DiagnosticCheck>,
    id: &str,
    label: &str,
    status: &str,
    detail: impl Into<String>,
    recommendation: Option<&str>,
) {
    checks.push(DiagnosticCheck {
        id: id.into(),
        label: label.into(),
        status: status.into(),
        detail: detail.into(),
        recommendation: recommendation.map(str::to_string),
    });
}

/// Runs read-only diagnostics. Never reads Discord credentials, tokens or
/// message content.
pub fn run(store: &Store, app_version: &str) -> AppResult<DiagnosticReport> {
    let mut checks = Vec::new();
    let current = settings::load(store)?;

    check(
        &mut checks,
        "app-version",
        "Application version",
        "ok",
        format!("COSA NOSTRA {app_version}"),
        None,
    );

    match store.ensure().and_then(|_| {
        let probe = store.path(".diagnostic-probe")?;
        std::fs::write(&probe, b"probe")?;
        std::fs::remove_file(&probe)?;
        Ok(())
    }) {
        Ok(()) => check(&mut checks, "data-dir", "Application data folder", "ok", format!("Writable: {}", store.root().display()), None),
        Err(err) => check(&mut checks, "data-dir", "Application data folder", "error", err.to_string(), Some("Check folder permissions or free disk space.")),
    }

    let installations = discord::detect(current.discord.custom_path.as_deref());
    if installations.is_empty() {
        check(&mut checks, "discord-detection", "Discord detection", "warning", "No Discord installation detected.", Some("Install Discord or set a custom Discord path in Settings."));
    } else {
        for install in &installations {
            check(
                &mut checks,
                &format!("discord-{}", install.id),
                &format!("Discord {} {}", install.branch, install.version),
                if install.has_asar { "ok" } else { "warning" },
                if install.has_asar { "app.asar found and readable." } else { "This client has no app.asar; integration is unsupported." },
                if install.has_asar { None } else { Some("Use a standard Discord desktop installation.") },
            );
            let status = installer::status(store, install);
            let (level, detail, recommendation) = if status.patched && status.backup_available {
                ("ok", status.detail.clone(), None)
            } else if status.needs_repair {
                ("warning", status.detail.clone(), Some("Open Home and run Repair."))
            } else {
                ("info", status.detail.clone(), Some("Install the COSA NOSTRA core from Home if you want Discord integration."))
            };
            check(&mut checks, &format!("core-{}", install.id), "COSA NOSTRA core", level, detail, recommendation);
        }
    }

    match backups::list(store) {
        Ok(items) if items.is_empty() => check(&mut checks, "backups", "Backups", "warning", "No backup exists yet.", Some("Create a backup before changing plugins or themes.")),
        Ok(items) => check(&mut checks, "backups", "Backups", "ok", format!("{} backup(s) available.", items.len()), None),
        Err(err) => check(&mut checks, "backups", "Backups", "error", err.to_string(), Some("Check the backups folder.")),
    }

    match plugins::list(store) {
        Ok(items) => {
            let broken: Vec<_> = items.iter().filter(|p| !p.integrity_ok).collect();
            if broken.is_empty() {
                check(&mut checks, "plugins", "Plugins", "ok", format!("{} plugin(s) installed, all integrity checks passed.", items.len()), None);
            } else {
                check(&mut checks, "plugins", "Plugins", "error", format!("{} plugin(s) failed integrity verification: {}", broken.len(), broken.iter().map(|p| p.manifest.id.clone()).collect::<Vec<_>>().join(", ")), Some("Remove and reinstall the affected plugins."));
            }
            let bad_permissions: Vec<_> = items.iter().filter(|p| p.manifest.permissions.iter().any(|perm| !plugins::ALLOWED_PERMISSIONS.contains(&perm.as_str()))).collect();
            if !bad_permissions.is_empty() {
                check(&mut checks, "plugin-permissions", "Plugin permissions", "error", format!("{} plugin(s) request unsupported permissions.", bad_permissions.len()), Some("Disable them and report the plugin."));
            }
        }
        Err(err) => check(&mut checks, "plugins", "Plugins", "error", err.to_string(), Some("Inspect the plugins folder.")),
    }

    match themes::list(store, &current.appearance.theme_id) {
        Ok(items) => {
            let active_exists = items.iter().any(|t| t.active);
            check(&mut checks, "themes", "Themes", if active_exists { "ok" } else { "warning" }, format!("{} theme(s) installed; active: {}.", items.len(), current.appearance.theme_id), if active_exists { None } else { Some("Select an existing theme in Themes.") });
        }
        Err(err) => check(&mut checks, "themes", "Themes", "error", err.to_string(), Some("Inspect the themes folder.")),
    }

    if let Ok(Some((id, css))) = themes::active_css(store) {
        let validation = themes::validate_css(&css);
        if validation.valid {
            check(&mut checks, "active-css", "Active theme stylesheet", "ok", format!("Theme {id} is valid ({} bytes).", css.len()), None);
        } else {
            check(&mut checks, "active-css", "Active theme stylesheet", "error", validation.errors.join("; "), Some("Fix the CSS in the Customization editor."));
        }
    }

    match updates::check(store, app_version) {
        Ok(status) if status.state == "not-configured" => check(&mut checks, "updates", "Update service", "info", status.message, Some("Configure an update feed URL in Settings to enable update checks.")),
        Ok(status) if status.state == "available" => check(&mut checks, "updates", "Update service", "warning", status.message, Some("Open Settings to review the update.")),
        Ok(status) => check(&mut checks, "updates", "Update service", "ok", status.message, None),
        Err(err) => check(&mut checks, "updates", "Update service", "warning", err.to_string(), Some("Check your network connection or the feed URL.")),
    }

    match available_space(store.root()) {
        Ok(space) if space < 250 * 1024 * 1024 => check(&mut checks, "disk-space", "Disk space", "warning", format!("Only {} free.", crate::security::human_size(space)), Some("Free at least 250 MB.")),
        Ok(space) => check(&mut checks, "disk-space", "Disk space", "ok", format!("{} free.", crate::security::human_size(space)), None),
        Err(err) => check(&mut checks, "disk-space", "Disk space", "warning", err.to_string(), None),
    }

    let mut summary = BTreeMap::new();
    for item in &checks {
        *summary.entry(item.status.clone()).or_insert(0) += 1;
    }
    Ok(DiagnosticReport {
        generated_at: Utc::now().to_rfc3339(),
        app_version: app_version.into(),
        platform: format!("{} {}", std::env::consts::OS, std::env::consts::ARCH),
        checks,
        summary,
    })
}

pub fn export(report: &DiagnosticReport, destination: &Path) -> AppResult<()> {
    if destination.exists() {
        return Err(AppError::Conflict(format!("{} already exists", destination.display())));
    }
    if let Some(parent) = destination.parent() {
        if !parent.exists() {
            return Err(AppError::NotFound("destination folder does not exist".into()));
        }
    }
    let json = serde_json::to_vec_pretty(report)?;
    std::fs::write(destination, json)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn produces_real_report_and_exports() {
        let dir = tempfile::tempdir().unwrap();
        let store = Store::new(dir.path());
        let report = run(&store, "0.1.0").unwrap();
        assert_eq!(report.app_version, "0.1.0");
        assert!(report.checks.iter().any(|c| c.id == "app-version"));
        assert!(report.checks.iter().any(|c| c.id == "data-dir" && c.status == "ok"));
        assert!(report.summary.values().sum::<u32>() as usize == report.checks.len());
        let out = dir.path().join("report.json");
        export(&report, &out).unwrap();
        assert!(out.is_file());
        assert!(export(&report, &out).is_err());
    }
}
