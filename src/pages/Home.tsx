import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Activity,
  AlertTriangle,
  Archive,
  CheckCircle2,
  ChevronRight,
  Download,
  Monitor,
  Palette,
  Play,
  Puzzle,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Wrench,
  XCircle,
} from "lucide-react";
import { api } from "../services/api";
import type { CoreStatus, DiscordInstallation, UpdateStatus } from "../types";
import { useAsync } from "../hooks/useAsync";
import { useToast } from "../components/Toast";
import {
  Badge,
  Button,
  Card,
  ErrorState,
  Field,
  Input,
  LoadingBlock,
  Modal,
  PageHeader,
  StatusPill,
  cn,
} from "../components/ui";

function StatCard({ label, value, icon, hint }: { label: string; value: string; icon: React.ReactNode; hint: string }) {
  return (
    <Card className="flex items-center gap-3.5 p-4">
      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-brand/25 bg-brand/10 text-brand-light">
        {icon}
      </div>
      <div className="min-w-0">
        <p className="text-[11px] uppercase tracking-[0.12em] text-muted">{label}</p>
        <p className="truncate font-display text-lg font-semibold text-ink">{value}</p>
        <p className="truncate text-[11px] text-muted/80">{hint}</p>
      </div>
    </Card>
  );
}

export function HomePage() {
  const navigate = useNavigate();
  const toast = useToast();
  const dashboard = useAsync(api.dashboard, []);
  const settingsQuery = useAsync(api.getSettings, []);
  const [pendingUpdate, setPendingUpdate] = useState<UpdateStatus | null>(null);
  const [consentTarget, setConsentTarget] = useState<DiscordInstallation | null>(null);
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [uninstallTarget, setUninstallTarget] = useState<CoreStatus | null>(null);
  const [forceUninstall, setForceUninstall] = useState(false);
  const [backupOpen, setBackupOpen] = useState(false);
  const [backupName, setBackupName] = useState("");

  const data = dashboard.data;

  // Automatic update *check* only (never an installation) when the user
  // enabled it and a feed is configured.
  useEffect(() => {
    const current = settingsQuery.data;
    if (!current?.general.autoUpdate || !current.updates.feedUrl) return;
    let cancelled = false;
    api
      .checkUpdates()
      .then((status) => {
        if (!cancelled && status.state === "available") setPendingUpdate(status);
      })
      .catch(() => {
        // A failed background check must never disturb the dashboard.
      });
    return () => {
      cancelled = true;
    };
  }, [settingsQuery.data]);

  async function run(key: string, action: () => Promise<unknown>, success: string) {
    setBusy(key);
    try {
      await action();
      toast.push(success, "success");
      await dashboard.reload();
    } catch (error) {
      toast.push(error instanceof Error ? error.message : String(error), "error");
    } finally {
      setBusy(null);
    }
  }

  async function openDiscord() {
    const installation = data?.installations[0];
    if (!installation) {
      toast.push("No Discord installation was detected.", "error");
      return;
    }
    try {
      await api.launchDiscord(installation.id);
    } catch (error) {
      toast.push(error instanceof Error ? error.message : String(error), "error");
    }
  }

  function openConsent(installation: DiscordInstallation) {
    setConsentTarget(installation);
    setConsent(false);
  }

  function coreFor(installation: DiscordInstallation): CoreStatus | undefined {
    return data?.coreStatuses.find((status) => status.installationId === installation.id);
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Home"
        subtitle="Your Discord customization command center. Every status below comes from the real application state."
        actions={
          <Button variant="secondary" size="sm" onClick={() => void dashboard.reload()} loading={dashboard.loading}>
            <RefreshCw className="h-3.5 w-3.5" /> Refresh
          </Button>
        }
      />

      {/* Hero */}
      <div className="relative overflow-hidden rounded-2xl border border-edge bg-panel">
        <img src="/brand/banner.png" alt="" className="absolute inset-0 h-full w-full object-cover opacity-45" aria-hidden />
        <div className="absolute inset-0 bg-gradient-to-r from-bg via-bg/85 to-bg/20" aria-hidden />
        <div className="relative flex flex-col gap-5 px-6 py-7 md:flex-row md:items-center md:justify-between md:px-8">
          <div className="max-w-xl space-y-2">
            <div className="flex items-center gap-2.5">
              <img src="/brand/logo.png" alt="COSA NOSTRA" className="h-11 w-11 rounded-xl border border-brand/40 object-cover shadow-glow" />
              <Badge tone="brand">v{data?.appVersion ?? "0.1.0"}</Badge>
            </div>
            <h2 className="font-display text-2xl font-semibold text-ink">Welcome to COSA NOSTRA</h2>
            <p className="text-sm leading-relaxed text-muted">
              A premium ecosystem to manage Discord plugins, themes, backups and diagnostics with full transparency.
              Nothing is modified without your consent.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => void openDiscord()}>
              <Play className="h-4 w-4" /> Open Discord
            </Button>
            <Button variant="secondary" onClick={() => navigate("/plugins")}>
              <Puzzle className="h-4 w-4" /> Manage plugins
            </Button>
          </div>
        </div>
      </div>

      {pendingUpdate ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-brand/30 bg-brand/10 px-4 py-3 text-sm">
          <div className="flex items-center gap-2 text-lavender">
            <Download className="h-4 w-4" />
            COSA NOSTRA {pendingUpdate.latestVersion} is available (current {pendingUpdate.currentVersion}).
          </div>
          <Button size="sm" variant="secondary" onClick={() => navigate("/settings")}>
            Review update
          </Button>
        </div>
      ) : null}

      {dashboard.error ? <ErrorState message={dashboard.error} onRetry={() => void dashboard.reload()} /> : null}
      {dashboard.loading && !data ? <LoadingBlock label="Reading application state…" /> : null}

      {data ? (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard label="Active plugins" value={String(data.enabledPlugins)} hint={`${data.pluginCount} installed`} icon={<Puzzle className="h-4.5 w-4.5" />} />
            <StatCard label="Themes" value={String(data.themeCount)} hint={`Active: ${data.activeTheme}`} icon={<Palette className="h-4.5 w-4.5" />} />
            <StatCard label="Backups" value={String(data.backupCount)} hint="Restorable checkpoints" icon={<Archive className="h-4.5 w-4.5" />} />
            <StatCard label="Discord clients" value={String(data.installations.length)} hint={data.installations.length ? "Detected on this PC" : "Not detected"} icon={<Monitor className="h-4.5 w-4.5" />} />
          </div>

          {/* System status */}
          <section className="space-y-3">
            <h3 className="text-sm font-semibold uppercase tracking-[0.14em] text-muted">System status</h3>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
              <StatusCard
                title="Discord"
                ok={data.installations.length > 0}
                value={data.installations.length > 0 ? `${data.installations.length} client(s) detected` : "Not detected"}
                detail={data.installations[0] ? `${data.installations[0].branch} ${data.installations[0].version}` : "Install Discord or set a custom path."}
              />
              <StatusCard
                title="COSA NOSTRA core"
                ok={data.coreStatuses.some((status) => status.patched)}
                warn={data.coreStatuses.some((status) => status.needsRepair)}
                value={data.coreStatuses.some((status) => status.patched) ? "Active" : "Not installed"}
                detail={data.coreStatuses.some((status) => status.needsRepair) ? "Repair required" : "Experimental Discord integration"}
              />
              <StatusCard
                title="Plugin system"
                ok
                value={data.pluginCount > 0 ? `${data.pluginCount} plugin(s)` : "Ready, no plugins"}
                detail="Integrity-checked at load time"
              />
              <StatusCard
                title="Update service"
                ok={data.updateConfigured}
                warn={!data.updateConfigured}
                value={data.updateConfigured ? "Configured" : "Not configured"}
                detail={data.updateConfigured ? "Feed URL set in Settings" : "No update feed URL set"}
              />
            </div>
          </section>

          {/* Installation center */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold uppercase tracking-[0.14em] text-muted">Installation center</h3>
              <Button size="sm" variant="ghost" onClick={() => navigate("/settings")}>
                Custom Discord path <ChevronRight className="h-3.5 w-3.5" />
              </Button>
            </div>

            {data.installations.length === 0 ? (
              <Card className="space-y-3 border-dashed">
                <div className="flex items-center gap-3 text-muted">
                  <Monitor className="h-5 w-5" />
                  <div>
                    <p className="font-medium text-ink">No Discord installation detected</p>
                    <p className="text-sm text-muted">
                      Install the Discord desktop client, or set a custom installation path in Settings.
                    </p>
                  </div>
                </div>
                <Button size="sm" variant="secondary" onClick={() => navigate("/settings")}>
                  Open Settings
                </Button>
              </Card>
            ) : (
              <div className="space-y-3">
                {data.installations.map((installation) => {
                  const core = coreFor(installation);
                  const patched = core?.patched ?? false;
                  return (
                    <Card key={installation.id} className="space-y-4">
                      <div className="flex flex-wrap items-start justify-between gap-4">
                        <div className="flex items-start gap-3">
                          <div className="mt-0.5 flex h-10 w-10 items-center justify-center rounded-xl border border-brand/25 bg-brand/10 text-brand-light">
                            <Monitor className="h-5 w-5" />
                          </div>
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <p className="font-medium text-ink">Discord {installation.branch}</p>
                              <Badge>v{installation.version}</Badge>
                              {installation.hasAsar ? <Badge tone="success">app.asar</Badge> : <Badge tone="warning">Unsupported layout</Badge>}
                              <Badge tone="info">Experimental</Badge>
                            </div>
                            <p className="max-w-xl break-all font-mono text-[11px] text-muted">{installation.resourcesPath}</p>
                          </div>
                        </div>
                        <div className="flex flex-col items-end gap-2">
                          {core ? <StatusPill status={patched ? "ok" : core.needsRepair ? "warning" : "info"} label={patched ? "Core active" : core.needsRepair ? "Repair needed" : "Not installed"} /> : null}
                          <div className="flex flex-wrap justify-end gap-2">
                            {!patched ? (
                              <Button size="sm" onClick={() => openConsent(installation)} disabled={!installation.hasAsar || Boolean(core?.conflictingMod)}>
                                <Download className="h-3.5 w-3.5" /> Install core
                              </Button>
                            ) : (
                              <Button
                                size="sm"
                                variant="secondary"
                                loading={busy === `repair-${installation.id}`}
                                onClick={() => void run(`repair-${installation.id}`, () => api.repairCore(installation.id), "COSA NOSTRA core repaired.")}
                              >
                                <Wrench className="h-3.5 w-3.5" /> Repair
                              </Button>
                            )}
                            {core?.installed ? (
                              <Button size="sm" variant="danger" onClick={() => { setForceUninstall(false); setUninstallTarget(core); }}>
                                <Trash2 className="h-3.5 w-3.5" /> Uninstall
                              </Button>
                            ) : null}
                          </div>
                        </div>
                      </div>
                      {core ? <p className="text-xs leading-relaxed text-muted">{core.detail}</p> : null}
                      <div className="flex items-start gap-2 rounded-xl border border-warning/20 bg-warning/5 px-3 py-2 text-[11px] leading-relaxed text-warning/90">
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                        Client injection is experimental and has not been validated against a live Discord client in this build.
                        Discord&apos;s Terms may restrict client modifications. A verified backup is always created first.
                      </div>
                    </Card>
                  );
                })}
              </div>
            )}
          </section>

          {/* Quick actions */}
          <section className="space-y-3">
            <h3 className="text-sm font-semibold uppercase tracking-[0.14em] text-muted">Quick actions</h3>
            <div className="grid grid-cols-2 gap-2 md:grid-cols-3 xl:grid-cols-5">
              <QuickAction icon={<Play className="h-4 w-4" />} label="Open Discord" onClick={() => void openDiscord()} />
              <QuickAction icon={<Puzzle className="h-4 w-4" />} label="Manage plugins" onClick={() => navigate("/plugins")} />
              <QuickAction icon={<Palette className="h-4 w-4" />} label="Browse themes" onClick={() => navigate("/themes")} />
              <QuickAction icon={<Archive className="h-4 w-4" />} label="Create backup" onClick={() => { setBackupName(`Manual backup ${new Date().toISOString().slice(0, 10)}`); setBackupOpen(true); }} />
              <QuickAction icon={<Activity className="h-4 w-4" />} label="Run diagnostics" onClick={() => navigate("/diagnostics")} />
            </div>
          </section>
        </>
      ) : null}

      {/* Consent dialog */}
      <Modal
        open={consentTarget !== null}
        onClose={() => setConsentTarget(null)}
        title="Install COSA NOSTRA core"
        description="Review exactly what will change before continuing."
        footer={
          <>
            <Button variant="ghost" onClick={() => setConsentTarget(null)}>Cancel</Button>
            <Button
              disabled={!consent || busy !== null}
              loading={busy === "install"}
              onClick={() =>
                void run(
                  "install",
                  async () => {
                    if (!consentTarget) return;
                    await api.installCore(consentTarget.id, true);
                    setConsentTarget(null);
                  },
                  "COSA NOSTRA core installed with a verified backup.",
                )
              }
            >
              <ShieldCheck className="h-4 w-4" /> Install to Discord
            </Button>
          </>
        }
      >
        {consentTarget ? (
          <div className="space-y-4 text-sm">
            <p className="text-muted">COSA NOSTRA will modify this file:</p>
            <p className="break-all rounded-xl border border-edge bg-bg/60 px-3 py-2 font-mono text-[11px] text-lavender">
              {consentTarget.resourcesPath}\app.asar
            </p>
            <ul className="space-y-2 text-xs leading-relaxed text-muted">
              <li className="flex gap-2"><CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-success" /> A byte-for-byte backup with a SHA-256 checksum is created first, in the COSA NOSTRA data folder.</li>
              <li className="flex gap-2"><CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-success" /> Only the ASAR archive is touched; your account data is never accessed.</li>
              <li className="flex gap-2"><CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-success" /> Uninstall restores the original archive and verifies it.</li>
              <li className="flex gap-2"><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning" /> Discord is closed automatically if running. Integration is experimental and not validated against a live client.</li>
              <li className="flex gap-2"><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning" /> Discord&apos;s Terms may restrict client modifications. You are responsible for how you use this.</li>
            </ul>
            <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-edge bg-surface/60 p-3 text-xs leading-relaxed text-ink">
              <input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} className="mt-0.5 h-4 w-4 accent-[#8B5CF6]" />
              I understand the modification, I have closed Discord, and I consent to COSA NOSTRA patching app.asar with a backup.
            </label>
          </div>
        ) : null}
      </Modal>

      {/* Uninstall dialog */}
      <Modal
        open={uninstallTarget !== null}
        onClose={() => setUninstallTarget(null)}
        title="Uninstall COSA NOSTRA core"
        description="The original app.asar backup will be restored and verified."
        footer={
          <>
            <Button variant="ghost" onClick={() => setUninstallTarget(null)}>Cancel</Button>
            <Button
              variant="danger"
              loading={busy === "uninstall"}
              onClick={() =>
                void run(
                  "uninstall",
                  async () => {
                    if (!uninstallTarget) return;
                    await api.uninstallCore(uninstallTarget.installationId, forceUninstall);
                    setUninstallTarget(null);
                  },
                  "COSA NOSTRA core removed and the original archive restored.",
                )
              }
            >
              <Trash2 className="h-4 w-4" /> Uninstall
            </Button>
          </>
        }
      >
        <div className="space-y-3 text-sm">
          <p className="text-muted">
            The Discord installation will be restored to its original state. If Discord updated since installation, the
            restore is refused by default to avoid breaking your client.
          </p>
          <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-danger/30 bg-danger/5 p-3 text-xs leading-relaxed text-ink">
            <input type="checkbox" checked={forceUninstall} onChange={(event) => setForceUninstall(event.target.checked)} className="mt-0.5 h-4 w-4 accent-[#f87171]" />
            Force removal even if Discord changed since installation. This can break Discord.
          </label>
        </div>
      </Modal>

      {/* Backup dialog */}
      <Modal
        open={backupOpen}
        onClose={() => setBackupOpen(false)}
        title="Create a backup"
        description="Settings, plugins and themes are archived. Discord credentials are never included."
        footer={
          <>
            <Button variant="ghost" onClick={() => setBackupOpen(false)}>Cancel</Button>
            <Button
              loading={busy === "backup"}
              onClick={() =>
                void run(
                  "backup",
                  async () => {
                    await api.createBackup(backupName);
                    setBackupOpen(false);
                  },
                  "Backup created.",
                )
              }
            >
              <Archive className="h-4 w-4" /> Create backup
            </Button>
          </>
        }
      >
        <Field label="Backup name">
          <Input value={backupName} onChange={(event) => setBackupName(event.target.value)} maxLength={80} autoFocus />
        </Field>
      </Modal>
    </div>
  );
}

function StatusCard({ title, value, detail, ok, warn }: { title: string; value: string; detail: string; ok?: boolean; warn?: boolean }) {
  return (
    <Card className={cn("space-y-2 p-4", warn && !ok && "border-warning/25")}>
      <div className="flex items-center justify-between">
        <p className="text-[11px] uppercase tracking-[0.12em] text-muted">{title}</p>
        {ok ? <CheckCircle2 className="h-4 w-4 text-success" /> : warn ? <AlertTriangle className="h-4 w-4 text-warning" /> : <XCircle className="h-4 w-4 text-muted" />}
      </div>
      <p className="text-sm font-medium text-ink">{value}</p>
      <p className="text-[11px] leading-relaxed text-muted">{detail}</p>
    </Card>
  );
}

function QuickAction({ icon, label, onClick }: { icon: React.ReactNode; label: string; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className="group flex items-center gap-2.5 rounded-xl border border-edge bg-panel/60 px-3.5 py-3 text-left text-xs font-medium text-muted transition hover:border-brand/40 hover:bg-elevated hover:text-ink"
    >
      <span className="text-brand-light transition group-hover:scale-110">{icon}</span>
      <span className="flex-1">{label}</span>
      <ChevronRight className="h-3 w-3 opacity-0 transition group-hover:opacity-100" />
    </button>
  );
}
