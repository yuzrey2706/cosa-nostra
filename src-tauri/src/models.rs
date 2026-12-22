use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

// ---------------------------------------------------------------------------
// Discord
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct DiscordInstallation {
    pub id: String,
    pub branch: String,
    pub version: String,
    pub app_path: String,
    pub resources_path: String,
    pub has_asar: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct CoreStatus {
    pub installation_id: String,
    pub installed: bool,
    pub patched: bool,
    pub backup_available: bool,
    pub backup_created_at: Option<String>,
    pub backup_discord_version: Option<String>,
    pub needs_repair: bool,
    pub detail: String,
    /// Another client modification detected in the same Discord install.
    #[serde(default)]
    pub conflicting_mod: Option<String>,
    /// Discord client injection is an experimental capability. Never presented
    /// as validated unless a real client was actually tested.
    pub experimental: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Capability {
    pub id: String,
    pub label: String,
    /// supported | partial | unsupported | untested | needs-update
    pub status: String,
    pub detail: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ClientProfile {
    pub installation: DiscordInstallation,
    /// electron | phoenix | unknown
    pub architecture: String,
    pub evidence: Vec<String>,
    /// supported | partial | unsupported | untested | needs-update
    pub overall: String,
    pub capabilities: Vec<Capability>,
}

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct GeneralSettings {
    pub language: String,
    pub launch_on_startup: bool,
    pub minimize_to_tray: bool,
    pub close_to_tray: bool,
    pub auto_update: bool,
    pub onboarding_complete: bool,
    /// Last application version whose "What's new" screen was acknowledged.
    pub last_seen_version: String,
}

impl Default for GeneralSettings {
    fn default() -> Self {
        Self { language: "fr".into(), launch_on_startup: false, minimize_to_tray: true, close_to_tray: false, auto_update: true, onboarding_complete: false, last_seen_version: String::new() }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct AppearanceSettings {
    pub theme_id: String,
    pub accent: String,
    pub animations: bool,
    pub density: String,
    pub transparency: bool,
}

impl Default for AppearanceSettings {
    fn default() -> Self {
        Self { theme_id: "cosa-nostra".into(), accent: "#8B5CF6".into(), animations: true, density: "comfortable".into(), transparency: false }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct PluginSettings {
    pub auto_update: bool,
    pub require_permission_confirmation: bool,
    pub compatibility_notifications: bool,
}

impl Default for PluginSettings {
    fn default() -> Self {
        Self { auto_update: false, require_permission_confirmation: true, compatibility_notifications: true }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct UpdateSettings {
    pub channel: String,
    /// Update feed. Empty means "not configured": the app must never invent
    /// update information.
    pub feed_url: String,
    /// GitHub repository ("owner/repo"). When set, releases are read from the
    /// GitHub API instead of the generic feed.
    pub github_repo: String,
}

impl Default for UpdateSettings {
    fn default() -> Self {
        Self { channel: "stable".into(), feed_url: String::new(), github_repo: String::new() }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct DiscordSettings {
    pub custom_path: Option<String>,
    pub selected_installation: Option<String>,
    /// stable | ptb | canary
    pub preferred_channel: String,
}

impl Default for DiscordSettings {
    fn default() -> Self {
        Self { custom_path: None, selected_installation: None, preferred_channel: "stable".into() }
    }
}

/// Preferences that COSA NOSTRA applies to Discord as generated CSS through
/// the loader. They are not native Discord settings.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct DiscordPreferences {
    /// 80..=130 percent.
    pub font_scale: u32,
    /// cozy | compact
    pub message_density: String,
    pub rounded_corners: bool,
    pub reduced_motion: bool,
    pub hide_avatars: bool,
    pub compact_member_list: bool,
}

impl Default for DiscordPreferences {
    fn default() -> Self {
        Self { font_scale: 100, message_density: "cozy".into(), rounded_corners: true, reduced_motion: false, hide_avatars: false, compact_member_list: false }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct MarketplaceSettings {
    /// Empty means the bundled development catalog is used.
    pub url: String,
    pub allow_unverified: bool,
}

impl Default for MarketplaceSettings {
    fn default() -> Self {
        Self { url: String::new(), allow_unverified: false }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Default)]
#[serde(rename_all = "camelCase")]
pub struct Settings {
    pub general: GeneralSettings,
    pub appearance: AppearanceSettings,
    pub plugins: PluginSettings,
    pub updates: UpdateSettings,
    pub marketplace: MarketplaceSettings,
    pub discord: DiscordSettings,
    pub discord_preferences: DiscordPreferences,
}

// ---------------------------------------------------------------------------
// Plugins / themes
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ChangelogEntry {
    pub version: String,
    pub notes: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct PluginManifest {
    pub id: String,
    pub name: String,
    pub version: String,
    pub author: String,
    pub description: String,
    pub category: String,
    #[serde(default)]
    pub permissions: Vec<String>,
    #[serde(default)]
    pub min_app_version: Option<String>,
    #[serde(default)]
    pub changelog: Vec<ChangelogEntry>,
    #[serde(default)]
    pub icon: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct InstalledPlugin {
    pub manifest: PluginManifest,
    pub enabled: bool,
    pub installed_at: String,
    pub integrity: String,
    /// False when index.js on disk no longer matches the recorded hash.
    pub integrity_ok: bool,
    pub source: String,
    pub size: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ThemeMeta {
    pub id: String,
    pub name: String,
    pub author: String,
    pub version: String,
    pub description: String,
    pub builtin: bool,
    pub updated_at: String,
    pub favorite: bool,
    pub size: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct InstalledTheme {
    pub meta: ThemeMeta,
    pub active: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct CssValidation {
    pub valid: bool,
    pub errors: Vec<String>,
    pub warnings: Vec<String>,
}

// ---------------------------------------------------------------------------
// Marketplace
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct MarketplaceItem {
    pub id: String,
    pub kind: String,
    pub name: String,
    pub author: String,
    pub description: String,
    pub version: String,
    pub category: String,
    pub downloads: u64,
    #[serde(default)]
    pub permissions: Vec<String>,
    /// "local-sample" for the bundled development catalog, "remote" for a
    /// configured marketplace endpoint.
    pub source: String,
    #[serde(default)]
    pub download_url: Option<String>,
    #[serde(default)]
    pub sha256: Option<String>,
    #[serde(default)]
    pub screenshots: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct MarketplaceCatalog {
    pub schema: u32,
    pub generated_at: String,
    pub items: Vec<MarketplaceItem>,
}

// ---------------------------------------------------------------------------
// Backups
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct BackupInfo {
    pub id: String,
    pub name: String,
    pub created_at: String,
    pub size: u64,
    pub path: String,
    pub app_version: String,
    pub includes: Vec<String>,
}

// ---------------------------------------------------------------------------
// Diagnostics
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct DiagnosticCheck {
    pub id: String,
    pub label: String,
    pub status: String, // "ok" | "warning" | "error" | "info"
    pub detail: String,
    #[serde(default)]
    pub recommendation: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct DiagnosticReport {
    pub generated_at: String,
    pub app_version: String,
    pub platform: String,
    pub checks: Vec<DiagnosticCheck>,
    pub summary: BTreeMap<String, u32>,
}

// ---------------------------------------------------------------------------
// Updates
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct UpdateFeed {
    pub version: String,
    pub notes: String,
    pub url: String,
    pub sha256: String,
    #[serde(default)]
    pub signature: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct UpdateStatus {
    /// "not-configured" | "up-to-date" | "available" | "error"
    pub state: String,
    pub current_version: String,
    pub latest_version: Option<String>,
    pub notes: Option<String>,
    pub download_url: Option<String>,
    /// SHA-256 of the installer when the source publishes one.
    pub sha256: Option<String>,
    pub verified: bool,
    pub message: String,
}
