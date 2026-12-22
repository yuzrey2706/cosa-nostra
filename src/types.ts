// Types mirroring the Rust models (serde camelCase).

export interface AppInfo {
  name: string;
  version: string;
  identifier: string;
  dataDir: string;
  logPath: string;
}

export interface DiscordInstallation {
  id: string;
  branch: string;
  version: string;
  appPath: string;
  resourcesPath: string;
  hasAsar: boolean;
}

export interface CoreStatus {
  installationId: string;
  installed: boolean;
  patched: boolean;
  backupAvailable: boolean;
  backupCreatedAt: string | null;
  backupDiscordVersion: string | null;
  needsRepair: boolean;
  detail: string;
  conflictingMod: string | null;
  experimental: boolean;
}

export type CapabilityStatus = "supported" | "partial" | "unsupported" | "untested" | "needs-update";

export interface Capability {
  id: string;
  label: string;
  status: CapabilityStatus;
  detail: string;
}

export interface ClientProfile {
  installation: DiscordInstallation;
  architecture: "electron" | "phoenix" | "unknown";
  evidence: string[];
  overall: CapabilityStatus;
  capabilities: Capability[];
}

export interface Dashboard {
  appVersion: string;
  installations: DiscordInstallation[];
  coreStatuses: CoreStatus[];
  pluginCount: number;
  enabledPlugins: number;
  themeCount: number;
  activeTheme: string;
  backupCount: number;
  updateConfigured: boolean;
}

export type PluginCategory =
  | "interface"
  | "appearance"
  | "accessibility"
  | "productivity"
  | "utilities"
  | "notifications"
  | "quality-of-life";

export interface ChangelogEntry {
  version: string;
  notes: string;
}

export interface PluginManifest {
  id: string;
  name: string;
  version: string;
  author: string;
  description: string;
  category: PluginCategory;
  permissions: string[];
  minAppVersion?: string | null;
  changelog: ChangelogEntry[];
  icon?: string | null;
}

export interface InstalledPlugin {
  manifest: PluginManifest;
  enabled: boolean;
  installedAt: string;
  integrity: string;
  integrityOk: boolean;
  source: string;
  size: number;
}

export interface ThemeMeta {
  id: string;
  name: string;
  author: string;
  version: string;
  description: string;
  builtin: boolean;
  updatedAt: string;
  favorite: boolean;
  size: number;
}

export interface InstalledTheme {
  meta: ThemeMeta;
  active: boolean;
}

export interface CssValidation {
  valid: boolean;
  errors: string[];
  warnings: string[];
}

export interface MarketplaceItem {
  id: string;
  kind: "plugin" | "theme";
  name: string;
  author: string;
  description: string;
  version: string;
  category: string;
  downloads: number;
  permissions: string[];
  source: "local-sample" | "remote";
  downloadUrl?: string | null;
  sha256?: string | null;
  screenshots: string[];
}

export interface MarketplaceCatalog {
  schema: number;
  generatedAt: string;
  items: MarketplaceItem[];
}

export interface GeneralSettings {
  language: "fr" | "en";
  launchOnStartup: boolean;
  minimizeToTray: boolean;
  closeToTray: boolean;
  autoUpdate: boolean;
  onboardingComplete: boolean;
  lastSeenVersion: string;
}

export interface AppearanceSettings {
  themeId: string;
  accent: string;
  animations: boolean;
  density: "comfortable" | "compact";
  transparency: boolean;
}

export interface PluginSettings {
  autoUpdate: boolean;
  requirePermissionConfirmation: boolean;
  compatibilityNotifications: boolean;
}

export interface UpdateSettings {
  channel: string;
  feedUrl: string;
  githubRepo: string;
}

export interface MarketplaceSettings {
  url: string;
  allowUnverified: boolean;
}

export interface DiscordSettings {
  customPath: string | null;
  selectedInstallation: string | null;
  preferredChannel: "stable" | "ptb" | "canary";
}

export interface DiscordPreferences {
  fontScale: number;
  messageDensity: "cozy" | "compact";
  roundedCorners: boolean;
  reducedMotion: boolean;
  hideAvatars: boolean;
  compactMemberList: boolean;
}

export interface Settings {
  general: GeneralSettings;
  appearance: AppearanceSettings;
  plugins: PluginSettings;
  updates: UpdateSettings;
  marketplace: MarketplaceSettings;
  discord: DiscordSettings;
  discordPreferences: DiscordPreferences;
}

export interface BackupInfo {
  id: string;
  name: string;
  createdAt: string;
  size: number;
  path: string;
  appVersion: string;
  includes: string[];
}

export interface DiagnosticCheck {
  id: string;
  label: string;
  status: "ok" | "warning" | "error" | "info";
  detail: string;
  recommendation?: string | null;
}

export interface DiagnosticReport {
  generatedAt: string;
  appVersion: string;
  platform: string;
  checks: DiagnosticCheck[];
  summary: Record<string, number>;
}

export interface UpdateStatus {
  state: "not-configured" | "up-to-date" | "available" | "error";
  currentVersion: string;
  latestVersion: string | null;
  notes: string | null;
  downloadUrl: string | null;
  sha256: string | null;
  verified: boolean;
  message: string;
}

export interface DownloadedUpdate {
  path: string;
  sha256: string;
  signaturePresent: boolean;
  signatureVerified: boolean;
  message: string;
}
