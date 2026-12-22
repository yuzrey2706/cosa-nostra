import { invoke } from "@tauri-apps/api/core";
import type {
  AppInfo,
  BackupInfo,
  ClientProfile,
  CoreStatus,
  CssValidation,
  Dashboard,
  DiagnosticReport,
  DiscordInstallation,
  DownloadedUpdate,
  InstalledPlugin,
  InstalledTheme,
  MarketplaceCatalog,
  PluginManifest,
  Settings,
  UpdateStatus,
} from "../types";

export const isTauri = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

export class BackendError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BackendError";
  }
}

/** Typed bridge to the Rust backend. Every command exists in commands.rs. */
async function call<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  if (!isTauri) {
    throw new BackendError(
      "The COSA NOSTRA backend is not available in a browser. Run the app with `npm run tauri dev`.",
    );
  }
  try {
    return await invoke<T>(command, args);
  } catch (error) {
    throw new BackendError(typeof error === "string" ? error : error instanceof Error ? error.message : "Unknown backend error");
  }
}

export const api = {
  appInfo: () => call<AppInfo>("app_info"),
  dashboard: () => call<Dashboard>("get_dashboard"),
  detectDiscord: () => call<DiscordInstallation[]>("detect_discord"),
  activeClient: () => call<DiscordInstallation | null>("active_client"),
  clientProfiles: () => call<ClientProfile[]>("client_profiles"),
  clientProfile: (installationId: string) => call<ClientProfile>("client_profile", { installationId }),
  forkStatuses: () => call<CoreStatus[]>("fork_statuses"),
  forkStatus: (installationId: string) => call<CoreStatus>("fork_status", { installationId }),
  installDiscordFork: (installationId: string, consent: boolean) =>
    call<CoreStatus>("install_discord_fork", { installationId, consent }),
  refreshDiscordFork: (installationId: string) =>
    call<CoreStatus>("refresh_discord_fork", { installationId }),
  uninstallDiscordFork: (installationId: string, force = false) =>
    call<CoreStatus>("uninstall_discord_fork", { installationId, force }),
  launchDiscord: (installationId: string) => call<void>("launch_discord", { installationId }),
  restartDiscord: (installationId: string) => call<void>("restart_discord", { installationId }),
  openDataFolder: () => call<void>("open_data_folder"),
  coreStatus: (installationId: string) => call<CoreStatus>("core_status", { installationId }),
  installCore: (installationId: string, consent: boolean) =>
    call<CoreStatus>("install_core", { installationId, consent }),
  uninstallCore: (installationId: string, force = false) =>
    call<CoreStatus>("uninstall_core", { installationId, force }),
  repairCore: (installationId: string) => call<CoreStatus>("repair_core", { installationId }),
  syncRuntime: () => call<string>("sync_runtime"),
  readRuntime: () => call<string>("read_runtime"),

  listPlugins: () => call<InstalledPlugin[]>("list_plugins"),
  inspectPlugin: (path: string) => call<PluginManifest>("inspect_plugin", { path }),
  installPluginFromFolder: (path: string) => call<InstalledPlugin>("install_plugin_from_folder", { path }),
  setPluginEnabled: (pluginId: string, enabled: boolean) =>
    call<InstalledPlugin[]>("set_plugin_enabled", { pluginId, enabled }),
  uninstallPlugin: (pluginId: string) => call<InstalledPlugin[]>("uninstall_plugin", { pluginId }),

  listThemes: () => call<InstalledTheme[]>("list_themes"),
  readThemeCss: (themeId: string) => call<string>("read_theme_css", { themeId }),
  exportThemeCss: (themeId: string, destination: string) => call<void>("export_theme_css", { themeId, destination }),
  createTheme: (name: string, author: string, description: string, css: string) =>
    call<InstalledTheme>("create_theme", { name, author, description, css }),
  importTheme: (path: string) => call<InstalledTheme>("import_theme", { path }),
  saveThemeCss: (themeId: string, css: string) => call<InstalledTheme>("save_theme_css", { themeId, css }),
  setActiveTheme: (themeId: string) => call<InstalledTheme[]>("set_active_theme", { themeId }),
  toggleThemeFavorite: (themeId: string) => call<void>("toggle_theme_favorite", { themeId }),
  deleteTheme: (themeId: string) => call<InstalledTheme[]>("delete_theme", { themeId }),
  validateCss: (css: string) => call<CssValidation>("validate_css", { css }),

  marketplaceCatalog: () => call<MarketplaceCatalog>("marketplace_catalog"),
  marketplaceInstall: (itemId: string) => call<string>("marketplace_install", { itemId }),
  marketplaceReport: (itemId: string, reason: string) => call<void>("marketplace_report", { itemId, reason }),

  getSettings: () => call<Settings>("get_settings"),
  saveSettings: async (settings: Settings) => {
    const saved = await call<Settings>("save_settings", { settings });
    window.dispatchEvent(new Event("cosa:settings-changed"));
    return saved;
  },
  resetSettings: async () => {
    const defaults = await call<Settings>("reset_settings");
    window.dispatchEvent(new Event("cosa:settings-changed"));
    return defaults;
  },

  listBackups: () => call<BackupInfo[]>("list_backups"),
  createBackup: (name: string) => call<BackupInfo>("create_backup", { name }),
  restoreBackup: async (backupId: string) => {
    await call<void>("restore_backup", { backupId });
    window.dispatchEvent(new Event("cosa:settings-changed"));
  },
  deleteBackup: (backupId: string) => call<BackupInfo[]>("delete_backup", { backupId }),
  exportBackup: (backupId: string, destination: string) => call<void>("export_backup", { backupId, destination }),
  importBackup: (source: string) => call<BackupInfo>("import_backup", { source }),

  runDiagnostics: () => call<DiagnosticReport>("run_diagnostics"),
  exportDiagnostics: (destination: string) => call<void>("export_diagnostics", { destination }),

  checkUpdates: () => call<UpdateStatus>("check_updates"),
  downloadUpdate: () => call<DownloadedUpdate>("download_update"),

  readLogs: (lines?: number) => call<string>("read_logs", { lines }),
  clearLogs: () => call<void>("clear_logs"),
};
