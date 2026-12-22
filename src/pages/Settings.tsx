import { useEffect, useState } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import {
  CheckCircle2,
  Download,
  FolderOpen,
  Info,
  RefreshCw,
  RotateCcw,
  Save,
  ScrollText,
  Trash2,
} from "lucide-react";
import { api } from "../services/api";
import type { Settings, UpdateStatus } from "../types";
import { useAsync } from "../hooks/useAsync";
import { useToast } from "../components/Toast";
import {
  Badge,
  Button,
  Card,
  ErrorState,
  Field,
  Input,
  KeyValue,
  LoadingBlock,
  Modal,
  PageHeader,
  Select,
  ToggleRow,
} from "../components/ui";

export function SettingsPage() {
  const toast = useToast();
  const settingsQuery = useAsync(api.getSettings, []);
  const themesQuery = useAsync(api.listThemes, []);
  const appInfo = useAsync(api.appInfo, []);
  const [draft, setDraft] = useState<Settings | null>(null);
  const [saving, setSaving] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [logsOpen, setLogsOpen] = useState(false);
  const [logs, setLogs] = useState("");
  const [logsLoading, setLogsLoading] = useState(false);
  const [updateStatus, setUpdateStatus] = useState<UpdateStatus | null>(null);
  const [checking, setChecking] = useState(false);
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    if (settingsQuery.data && !draft) setDraft(settingsQuery.data);
  }, [settingsQuery.data, draft]);

  function patchSection<K extends keyof Settings>(key: K, patch: Partial<Settings[K]>) {
    setDraft((prev) => (prev ? { ...prev, [key]: { ...prev[key], ...patch } } : prev));
  }

  const dirty = Boolean(draft && settingsQuery.data && JSON.stringify(draft) !== JSON.stringify(settingsQuery.data));

  async function saveSettings() {
    if (!draft) return;
    setSaving(true);
    try {
      const saved = await api.saveSettings(draft);
      setDraft(saved);
      settingsQuery.setData(saved);
      toast.push("Settings saved.", "success");
    } catch (error) {
      toast.push(error instanceof Error ? error.message : String(error), "error");
    } finally {
      setSaving(false);
    }
  }

  async function resetAll() {
    try {
      const defaults = await api.resetSettings();
      setDraft(defaults);
      settingsQuery.setData(defaults);
      setResetOpen(false);
      toast.push("Settings reset to defaults.", "success");
    } catch (error) {
      toast.push(error instanceof Error ? error.message : String(error), "error");
    }
  }

  async function openLogs() {
    setLogsOpen(true);
    setLogsLoading(true);
    try {
      setLogs(await api.readLogs(400));
    } catch (error) {
      setLogs(`Unable to read logs: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      setLogsLoading(false);
    }
  }

  async function clearLogs() {
    try {
      await api.clearLogs();
      setLogs("");
      toast.push("Logs cleared.", "success");
    } catch (error) {
      toast.push(error instanceof Error ? error.message : String(error), "error");
    }
  }

  async function chooseDiscordFolder() {
    try {
      const selected = await open({ directory: true, multiple: false, title: "Select Discord resources or installation folder" });
      if (typeof selected === "string") patchSection("discord", { customPath: selected });
    } catch (error) {
      toast.push(error instanceof Error ? error.message : String(error), "error");
    }
  }

  async function checkUpdates() {
    setChecking(true);
    try {
      setUpdateStatus(await api.checkUpdates());
    } catch (error) {
      toast.push(error instanceof Error ? error.message : String(error), "error");
    } finally {
      setChecking(false);
    }
  }

  async function downloadUpdate() {
    setDownloading(true);
    try {
      const result = await api.downloadUpdate();
      toast.push(result.message, "success");
    } catch (error) {
      toast.push(error instanceof Error ? error.message : String(error), "error");
    } finally {
      setDownloading(false);
    }
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Settings"
        subtitle="Configure COSA NOSTRA. Preferences are validated by the backend before being stored."
        actions={
          <>
            {dirty ? <Badge tone="warning">Unsaved changes</Badge> : null}
            <Button variant="secondary" onClick={() => setResetOpen(true)}>
              <RotateCcw className="h-4 w-4" /> Reset
            </Button>
            <Button onClick={() => void saveSettings()} loading={saving} disabled={!dirty}>
              <Save className="h-4 w-4" /> Save changes
            </Button>
          </>
        }
      />

      {settingsQuery.error ? <ErrorState message={settingsQuery.error} onRetry={() => void settingsQuery.reload()} /> : null}
      {!draft && settingsQuery.loading ? <LoadingBlock label="Loading settings…" /> : null}

      {draft ? (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-[1.6fr_1fr]">
          <div className="space-y-4">
            <Card className="space-y-3">
              <h3 className="font-medium text-ink">General</h3>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                <Field label="Language" hint="Interface language preference.">
                  <Select value={draft.general.language} onChange={(event) => patchSection("general", { language: event.target.value as "fr" | "en" })}>
                    <option value="fr">Français</option>
                    <option value="en">English</option>
                  </Select>
                </Field>
                <Field label="Update channel">
                  <Select value={draft.updates.channel} onChange={(event) => patchSection("updates", { channel: event.target.value })}>
                    <option value="stable">Stable</option>
                    <option value="beta">Beta</option>
                  </Select>
                </Field>
              </div>
              <div className="divide-y divide-edge/50">
                <ToggleRow title="Launch on startup" description="Registers COSA NOSTRA in your Windows startup entries. You can remove it at any time." checked={draft.general.launchOnStartup} onChange={(value) => patchSection("general", { launchOnStartup: value })} />
                <ToggleRow title="Minimize to tray" description="Hide the window to the tray when minimized." checked={draft.general.minimizeToTray} onChange={(value) => patchSection("general", { minimizeToTray: value })} />
                <ToggleRow title="Close to tray" description="Keep COSA NOSTRA running in the tray when you close the window." checked={draft.general.closeToTray} onChange={(value) => patchSection("general", { closeToTray: value })} />
                <ToggleRow title="Automatic updates" description="Check the configured feed automatically. Downloads are always hash-verified and never installed silently." checked={draft.general.autoUpdate} onChange={(value) => patchSection("general", { autoUpdate: value })} />
              </div>
            </Card>

            <Card className="space-y-3">
              <h3 className="font-medium text-ink">Appearance</h3>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                <Field label="Discord theme">
                  <Select value={draft.appearance.themeId} onChange={(event) => patchSection("appearance", { themeId: event.target.value })}>
                    {(themesQuery.data ?? []).map((theme) => (
                      <option key={theme.meta.id} value={theme.meta.id}>{theme.meta.name}</option>
                    ))}
                  </Select>
                </Field>
                <Field label="Accent colour">
                  <div className="flex items-center gap-2">
                    <input type="color" value={draft.appearance.accent} onChange={(event) => patchSection("appearance", { accent: event.target.value })} className="h-10 w-14 cursor-pointer rounded-lg border border-edge bg-transparent" />
                    <Input value={draft.appearance.accent} onChange={(event) => patchSection("appearance", { accent: event.target.value })} className="font-mono" maxLength={7} />
                  </div>
                </Field>
                <Field label="Interface density">
                  <Select value={draft.appearance.density} onChange={(event) => patchSection("appearance", { density: event.target.value as "comfortable" | "compact" })}>
                    <option value="comfortable">Comfortable</option>
                    <option value="compact">Compact</option>
                  </Select>
                </Field>
              </div>
              <div className="divide-y divide-edge/50">
                <ToggleRow title="Animations" description="Enable interface motion. Windows reduced-motion settings always take precedence." checked={draft.appearance.animations} onChange={(value) => patchSection("appearance", { animations: value })} />
                <ToggleRow title="Transparency" description="Translucent panels and backdrop blur." checked={draft.appearance.transparency} onChange={(value) => patchSection("appearance", { transparency: value })} />
              </div>
            </Card>

            <Card className="space-y-3">
              <h3 className="font-medium text-ink">Plugins</h3>
              <div className="divide-y divide-edge/50">
                <ToggleRow title="Confirm permissions" description="Show requested permissions and wait for confirmation before installing a plugin." checked={draft.plugins.requirePermissionConfirmation} onChange={(value) => patchSection("plugins", { requirePermissionConfirmation: value })} />
              </div>
            </Card>

            <Card className="space-y-3">
              <h3 className="font-medium text-ink">Discord integration</h3>
              <Field label="Custom Discord path" hint="Optional. A Discord resources folder, app-<version> folder, or Discord root. Detection stays read-only until you install the core.">
                <div className="flex gap-2">
                  <Input value={draft.discord.customPath ?? ""} onChange={(event) => patchSection("discord", { customPath: event.target.value || null })} placeholder="C:\Users\you\AppData\Local\Discord" />
                  <Button variant="secondary" onClick={() => void chooseDiscordFolder()}>
                    <FolderOpen className="h-4 w-4" /> Browse
                  </Button>
                </div>
              </Field>
            </Card>

            <Card className="space-y-3">
              <h3 className="font-medium text-ink">Updates & marketplace</h3>
              <Field label="Update feed URL" hint="HTTPS JSON feed: { version, notes, url, sha256, signature? }. Leave empty to disable update checks.">
                <Input value={draft.updates.feedUrl} onChange={(event) => patchSection("updates", { feedUrl: event.target.value })} placeholder="https://example.com/cosa-nostra/latest.json" />
              </Field>
              <Field label="Marketplace URL" hint="HTTPS catalog endpoint. Leave empty to use the clearly-labeled local sample catalog.">
                <Input value={draft.marketplace.url} onChange={(event) => patchSection("marketplace", { url: event.target.value })} placeholder="https://example.com/cosa-nostra/marketplace.json" />
              </Field>

              <div className="space-y-2 rounded-xl border border-edge bg-surface/50 p-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium text-ink">Update check</p>
                    <p className="text-[11px] text-muted">No update is ever installed silently.</p>
                  </div>
                  <Button size="sm" variant="secondary" onClick={() => void checkUpdates()} loading={checking}>
                    <RefreshCw className="h-3.5 w-3.5" /> Check
                  </Button>
                </div>
                {updateStatus ? (
                  <div className="space-y-1.5 text-xs">
                    <div className="flex items-center gap-2">
                      <Badge tone={updateStatus.state === "available" ? "warning" : updateStatus.state === "error" ? "danger" : updateStatus.state === "up-to-date" ? "success" : "neutral"}>
                        {updateStatus.state}
                      </Badge>
                      <span className="text-muted">current {updateStatus.currentVersion}{updateStatus.latestVersion ? ` · latest ${updateStatus.latestVersion}` : ""}</span>
                    </div>
                    <p className="leading-relaxed text-muted">{updateStatus.message}</p>
                    {updateStatus.notes ? <p className="rounded-lg bg-bg/60 p-2 leading-relaxed text-muted">{updateStatus.notes}</p> : null}
                    {updateStatus.state === "available" ? (
                      <Button size="sm" onClick={() => void downloadUpdate()} loading={downloading}>
                        <Download className="h-3.5 w-3.5" /> Download verified installer
                      </Button>
                    ) : null}
                  </div>
                ) : null}
              </div>
            </Card>
          </div>

          <div className="space-y-4">
            <Card className="space-y-3">
              <h3 className="font-medium text-ink">Application</h3>
              {appInfo.data ? (
                <>
                  <KeyValue label="Version">{appInfo.data.version}</KeyValue>
                  <KeyValue label="Identifier">{appInfo.data.identifier}</KeyValue>
                  <KeyValue label="Data folder"><span className="font-mono text-[10px]">{appInfo.data.dataDir}</span></KeyValue>
                  <KeyValue label="Log file"><span className="font-mono text-[10px]">{appInfo.data.logPath}</span></KeyValue>
                  <div className="flex gap-2 pt-1">
                    <Button size="sm" variant="secondary" onClick={() => void api.openDataFolder()}>
                      <FolderOpen className="h-3.5 w-3.5" /> Open data folder
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => void openLogs()}>
                      <ScrollText className="h-3.5 w-3.5" /> Logs
                    </Button>
                  </div>
                </>
              ) : (
                <p className="text-xs text-muted">Application information unavailable.</p>
              )}
            </Card>

            <Card className="space-y-3">
              <h3 className="font-medium text-ink">Configuration files</h3>
              <p className="text-xs leading-relaxed text-muted">
                Export and import your configuration through Backups: a <span className="font-mono">.cnbackup</span>{" "}
                archive contains settings, plugins and themes, and is validated before restoration.
              </p>
              <div className="flex items-start gap-2 rounded-lg border border-edge bg-surface/50 p-2.5 text-[11px] leading-relaxed text-muted">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand-light" />
                Cache and temporary marketplace downloads can be cleared safely. Logs are kept until you clear them.
              </div>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="secondary" onClick={() => void clearLogs()}>
                  <Trash2 className="h-3.5 w-3.5" /> Clear logs
                </Button>
                <Button size="sm" variant="ghost" onClick={() => void openLogs()}>
                  <ScrollText className="h-3.5 w-3.5" /> View logs
                </Button>
              </div>
            </Card>

            <Card className="space-y-2 border-brand/20 bg-brand/5">
              <div className="flex items-center gap-2 text-brand-light">
                <CheckCircle2 className="h-4 w-4" />
                <p className="text-sm font-medium">Privacy first</p>
              </div>
              <p className="text-[11px] leading-relaxed text-muted">
                COSA NOSTRA never reads your Discord messages, tokens or credentials. Backups and diagnostics only
                cover application-managed files.
              </p>
            </Card>
          </div>
        </div>
      ) : null}

      <Modal
        open={resetOpen}
        onClose={() => setResetOpen(false)}
        title="Reset all settings"
        description="Appearance, plugin, update and Discord preferences return to their defaults. Installed plugins and themes are kept."
        footer={
          <>
            <Button variant="ghost" onClick={() => setResetOpen(false)}>Cancel</Button>
            <Button variant="danger" onClick={() => void resetAll()}>
              <RotateCcw className="h-4 w-4" /> Reset settings
            </Button>
          </>
        }
      >
        <p className="text-sm text-muted">This cannot be undone, but a backup can restore your previous configuration.</p>
      </Modal>

      <Modal open={logsOpen} onClose={() => setLogsOpen(false)} title="Application logs" description="Stored locally in your COSA NOSTRA data folder." width="max-w-3xl">
        {logsLoading ? (
          <LoadingBlock label="Reading logs…" />
        ) : logs ? (
          <pre className="max-h-[55vh] overflow-auto rounded-xl border border-edge bg-bg/80 p-3 font-mono text-[11px] leading-relaxed text-muted">{logs}</pre>
        ) : (
          <p className="text-sm text-muted">No log entries yet.</p>
        )}
      </Modal>
    </div>
  );
}
