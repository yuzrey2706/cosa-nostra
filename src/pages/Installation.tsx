import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { open } from "@tauri-apps/plugin-dialog";
import {
  ArrowUpCircle,
  BookOpen,
  Cpu,
  Download,
  FolderOpen,
  Monitor,
  Music2,
  Power,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { api } from "../services/api";
import type { ClientProfile, CoreStatus, UpdateStatus } from "../types";
import { useAsync } from "../hooks/useAsync";
import { useToast } from "../components/Toast";
import { CompatibilityBadge } from "../components/CompatibilityBadge";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Field,
  Input,
  LoadingBlock,
  Modal,
  StatusPill,
  cn,
} from "../components/ui";

function statusTone(status: CoreStatus | undefined): "ok" | "warning" | "info" | "error" | "neutral" {
  if (!status) return "neutral";
  if (status.patched) return "ok";
  if (status.conflictingMod) return "error";
  if (status.needsRepair) return "warning";
  return "info";
}

function statusLabel(status: CoreStatus | undefined): string {
  if (!status) return "Unknown";
  if (status.patched) return "Installed";
  if (status.conflictingMod) return "Conflict";
  if (status.needsRepair) return "Needs attention";
  return "Not installed";
}

export function InstallationPage() {
  const navigate = useNavigate();
  const toast = useToast();
  const settingsQuery = useAsync(api.getSettings, []);
  const appInfo = useAsync(api.appInfo, []);
  const profiles = useAsync(api.clientProfiles, []);
  const statuses = useAsync(api.forkStatuses, []);
  const activeClient = useAsync(api.activeClient, []);
  const [busy, setBusy] = useState<string | null>(null);
  const [consentTarget, setConsentTarget] = useState<ClientProfile | null>(null);
  const [consent, setConsent] = useState(false);
  const [uninstallTarget, setUninstallTarget] = useState<CoreStatus | null>(null);
  const [forceUninstall, setForceUninstall] = useState(false);
  const [restartTarget, setRestartTarget] = useState<ClientProfile | null>(null);
  const [update, setUpdate] = useState<UpdateStatus | null>(null);
  const [checking, setChecking] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [repoDraft, setRepoDraft] = useState("");
  const autoChecked = useRef(false);
  const [whatsNewOpen, setWhatsNewOpen] = useState(false);
  const [savingSeen, setSavingSeen] = useState(false);

  useEffect(() => {
    if (settingsQuery.data) setRepoDraft(settingsQuery.data.updates.githubRepo);
  }, [settingsQuery.data]);

  useEffect(() => {
    if (
      appInfo.data &&
      settingsQuery.data &&
      settingsQuery.data.general.lastSeenVersion !== appInfo.data.version
    ) {
      setWhatsNewOpen(true);
    }
  }, [appInfo.data, settingsQuery.data]);

  // Automatic update check at launch (never an automatic installation).
  useEffect(() => {
    const current = settingsQuery.data;
    if (autoChecked.current || !current) return;
    if (!current.general.autoUpdate) return;
    if (!current.updates.githubRepo && !current.updates.feedUrl) return;
    autoChecked.current = true;
    void checkUpdates();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settingsQuery.data]);

  function statusFor(id: string): CoreStatus | undefined {
    return statuses.data?.find((status) => status.installationId === id);
  }

  async function reloadClients() {
    await Promise.all([profiles.reload(), statuses.reload(), activeClient.reload()]);
  }

  async function run(key: string, action: () => Promise<unknown>, success: string) {
    setBusy(key);
    try {
      await action();
      toast.push(success, "success");
      await reloadClients();
    } catch (error) {
      toast.push(error instanceof Error ? error.message : String(error), "error");
    } finally {
      setBusy(null);
    }
  }

  async function chooseDiscordFolder() {    try {
      const selected = await open({ directory: true, multiple: false, title: "Select the Discord installation folder" });
      if (typeof selected !== "string" || !settingsQuery.data) return;
      const current = settingsQuery.data;
      const saved = await api.saveSettings({ ...current, discord: { ...current.discord, customPath: selected } });
      settingsQuery.setData(saved);
      toast.push("Discord path saved.", "success");
      await reloadClients();
    } catch (error) {
      toast.push(error instanceof Error ? error.message : String(error), "error");
    }
  }

  async function installAndRestart(profile: ClientProfile) {
    setBusy("install");
    try {
      await api.installDiscordFork(profile.installation.id, true);
      setConsentTarget(null);
      await reloadClients();
      try {
        await api.restartDiscord(profile.installation.id);
        toast.push("COSA NOSTRA installed and Discord restarted.", "success");
      } catch (error) {
        toast.push(
          `Installed, but Discord could not be restarted: ${error instanceof Error ? error.message : String(error)}`,
          "error",
        );
      }
    } catch (error) {
      toast.push(error instanceof Error ? error.message : String(error), "error");
    } finally {
      setBusy(null);
    }
  }

  async function checkUpdates() {
    setChecking(true);
    try {
      setUpdate(await api.checkUpdates());
    } catch (error) {
      toast.push(error instanceof Error ? error.message : String(error), "error");
    } finally {
      setChecking(false);
    }
  }

  async function saveGithubRepo() {
    const current = settingsQuery.data;
    if (!current) return;
    setBusy("repo");
    try {
      const saved = await api.saveSettings({
        ...current,
        updates: { ...current.updates, githubRepo: repoDraft.trim() },
      });
      settingsQuery.setData(saved);
      setUpdate(null);
      toast.push("GitHub repository saved.", "success");
    } catch (error) {
      toast.push(error instanceof Error ? error.message : String(error), "error");
    } finally {
      setBusy(null);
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

  async function dismissWhatsNew() {
    setWhatsNewOpen(false);
    if (!settingsQuery.data || !appInfo.data) return;
    setSavingSeen(true);
    try {
      const saved = await api.saveSettings({
        ...settingsQuery.data,
        general: { ...settingsQuery.data.general, lastSeenVersion: appInfo.data.version },
      });
      settingsQuery.setData(saved);
    } catch (error) {
      toast.push(error instanceof Error ? error.message : String(error), "error");
    } finally {
      setSavingSeen(false);
    }
  }

  const loadingClients = (profiles.loading || statuses.loading) && !profiles.data;
  const activeProfile = profiles.data?.find((profile) => profile.installation.id === activeClient.data?.id);
  const activeStatus = activeClient.data ? statusFor(activeClient.data.id) : undefined;

  return (
    <div className="h-screen overflow-y-auto">
      <header className="sticky top-0 z-20 border-b border-edge/70 bg-bg/85 backdrop-blur">
        <div className="mx-auto flex w-full max-w-5xl items-center gap-3 px-6 py-4">
          <img src="/brand/logo.png" alt="COSA NOSTRA" className="h-10 w-10 rounded-xl border border-brand/30 object-cover shadow-glow" />
          <div>
            <p className="font-display text-sm font-bold tracking-[0.16em] text-ink">COSA NOSTRA</p>
            <p className="text-[10px] uppercase tracking-[0.14em] text-muted">Discord customization</p>
          </div>
          <Button size="sm" variant="secondary" className="ml-auto" onClick={() => navigate("/documentation")}>
            <BookOpen className="h-3.5 w-3.5" /> Documentation
          </Button>
        </div>
      </header>
      <main className="mx-auto w-full max-w-5xl px-6 py-7">
        <div className="space-y-5">
        <div className="space-y-1">
          <h1 className="font-display text-2xl font-semibold text-ink">Installation</h1>
          <p className="text-sm leading-relaxed text-muted">
            Install COSA NOSTRA into Discord, check for updates, or remove it. The COSA NOSTRA panel and all Vencord
            plugins appear inside Discord after a restart.
          </p>
        </div>

        {/* Auto update notice */}
        {update?.state === "available" ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-warning/30 bg-warning/10 px-4 py-3 text-sm">
            <div className="flex items-center gap-2 text-warning">
              <ArrowUpCircle className="h-4 w-4" />
              COSA NOSTRA {update.latestVersion} is available (you are on {update.currentVersion}).
            </div>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => document.getElementById("app-updates")?.scrollIntoView({ behavior: "smooth" })}
            >
              Review update
            </Button>
          </div>
        ) : null}

        {/* Auto-detected active client */}
        {activeProfile ? (
          <Card className="flex flex-wrap items-center gap-3 border-brand/35 bg-brand/5 p-4">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-brand/30 bg-brand/15 text-brand-light">
              <Monitor className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <p className="text-sm font-medium text-ink">Detected client: Discord {activeProfile.installation.branch}</p>
                <Badge>v{activeProfile.installation.version}</Badge>
                <Badge tone="brand" className="uppercase">{activeProfile.architecture}</Badge>
                <Badge tone="success">Active</Badge>
              </div>
              <p className="text-[11px] text-muted">Running now, or selected as your default Discord client.</p>
            </div>
            {activeStatus?.installed ? (
              <Button size="sm" variant="secondary" onClick={() => setRestartTarget(activeProfile)}>
                <RefreshCw className="h-3.5 w-3.5" /> Restart Discord
              </Button>
            ) : (
              <Button
                size="sm"
                disabled={Boolean(activeStatus?.conflictingMod) || activeProfile.architecture !== "electron" || !activeProfile.installation.hasAsar}
                onClick={() => {
                  setConsent(false);
                  setConsentTarget(activeProfile);
                }}
              >
                <Download className="h-3.5 w-3.5" /> Setup
              </Button>
            )}
          </Card>
        ) : null}

        {/* Discord clients */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-semibold uppercase tracking-[0.14em] text-muted">Discord clients</h2>
            <div className="flex gap-2">
              <Button size="sm" variant="ghost" onClick={() => void chooseDiscordFolder()} disabled={!settingsQuery.data}>
                <FolderOpen className="h-3.5 w-3.5" /> Browse
              </Button>
              <Button size="sm" variant="ghost" onClick={() => void reloadClients()} loading={profiles.loading || statuses.loading}>
                <RefreshCw className="h-3.5 w-3.5" /> Refresh
              </Button>
            </div>
          </div>

          {profiles.error ? <ErrorState message={profiles.error} onRetry={() => void reloadClients()} /> : null}
          {loadingClients ? <LoadingBlock label="Detecting Discord…" /> : null}

          {profiles.data ? (
            profiles.data.length === 0 ? (
              <EmptyState
                icon={<Monitor className="h-5 w-5" />}
                title="Discord not detected"
                description="Install Discord Stable, PTB or Canary, or select your Discord folder manually."
                action={
                  <Button size="sm" variant="secondary" onClick={() => void chooseDiscordFolder()}>
                    <FolderOpen className="h-3.5 w-3.5" /> Select Discord folder
                  </Button>
                }
              />
            ) : (
              profiles.data.map((profile) => {
                const status = statusFor(profile.installation.id);
                const tone = statusTone(status);
                const blocked = Boolean(status?.conflictingMod) || profile.architecture !== "electron" || !profile.installation.hasAsar;
                const installed = Boolean(status?.installed);
                return (
                  <Card key={profile.installation.id} className="space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="flex min-w-0 items-start gap-3">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-brand/25 bg-brand/10 text-brand-light">
                          <Monitor className="h-5 w-5" />
                        </div>
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <p className="font-medium text-ink">Discord {profile.installation.branch}</p>
                            <Badge>v{profile.installation.version}</Badge>
                            <Badge tone="brand" className="uppercase">
                              <Cpu className="h-3 w-3" /> {profile.architecture}
                            </Badge>
                            <CompatibilityBadge status={profile.overall} />
                            {activeClient.data?.id === profile.installation.id ? <Badge tone="success">Active</Badge> : null}
                            {status?.conflictingMod ? <Badge tone="danger">{status.conflictingMod} detected</Badge> : null}
                          </div>
                          <p className="max-w-2xl break-all font-mono text-[11px] text-muted">{profile.installation.resourcesPath}</p>
                        </div>
                      </div>
                      <div className="flex flex-col items-end gap-1.5">
                        <StatusPill status={tone} label={statusLabel(status)} />
                        <span className="text-[10px] text-muted/70">Experimental</span>
                      </div>
                    </div>

                    {status?.detail ? (
                      <p className={cn("rounded-xl border px-3 py-2 text-[11px] leading-relaxed", tone === "error" ? "border-danger/25 bg-danger/5 text-danger/90" : "border-edge bg-surface/40 text-muted")}>
                        {status.detail}
                      </p>
                    ) : null}

                    <div className="flex flex-wrap items-center gap-2 border-t border-edge/60 pt-3">
                      {!installed ? (
                        <Button
                          size="sm"
                          disabled={blocked}
                          onClick={() => {
                            setConsent(false);
                            setConsentTarget(profile);
                          }}
                        >
                          <Download className="h-3.5 w-3.5" /> Install for Discord
                        </Button>
                      ) : (
                        <Button
                          size="sm"
                          variant="danger"
                          onClick={() => {
                            setForceUninstall(false);
                            setUninstallTarget(status ?? null);
                          }}
                        >
                          <Trash2 className="h-3.5 w-3.5" /> Uninstall
                        </Button>
                      )}
                      {installed ? (
                        <Button
                          size="sm"
                          variant="secondary"
                          loading={busy === "refresh"}
                          onClick={() =>
                            void run(
                              "refresh",
                              () => api.refreshDiscordFork(profile.installation.id),
                              "Discord files updated. Restart Discord to apply.",
                            )
                          }
                        >
                          <RefreshCw className="h-3.5 w-3.5" /> Update files
                        </Button>
                      ) : null}
                      <Button size="sm" variant="secondary" onClick={() => setRestartTarget(profile)}>
                        <RefreshCw className="h-3.5 w-3.5" /> Restart Discord
                      </Button>
                      <span className="ml-auto text-[10px] text-muted/70">
                        {blocked && !installed
                          ? status?.conflictingMod
                            ? "Remove the other client mod first"
                            : "This client cannot be patched safely"
                          : "GPL-3.0 · Vencord-compatible fork"}
                      </span>
                    </div>
                  </Card>
                );
              })
            )
          ) : null}
        </section>

        {/* Updates */}
        <section className="space-y-3">
          <h2 className="text-xs font-semibold uppercase tracking-[0.14em] text-muted">Application updates</h2>
          <Card className="space-y-3" id="app-updates">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <ArrowUpCircle className="h-4 w-4 text-brand-light" />
                <div>
                  <p className="text-sm font-medium text-ink">Check for updates</p>
                  <p className="text-[11px] text-muted">Checks your GitHub repository (or the configured update feed). No update is installed silently.</p>
                </div>
              </div>
              <Button size="sm" variant="secondary" onClick={() => void checkUpdates()} loading={checking}>
                <RefreshCw className="h-3.5 w-3.5" /> Check now
              </Button>
            </div>
            <div className="flex flex-wrap items-end gap-2 rounded-xl border border-edge bg-surface/40 p-3">
              <Field label="GitHub repository" hint="owner/repo - reads the latest release and its notes from the GitHub API. The release asset must publish a SHA-256 digest to be downloadable." className="min-w-[220px] flex-1">
                <Input value={repoDraft} onChange={(event) => setRepoDraft(event.target.value)} placeholder="owner/repo" maxLength={120} />
              </Field>
              <Button size="sm" variant="secondary" onClick={() => void saveGithubRepo()} loading={busy === "repo"} disabled={!settingsQuery.data}>
                Save
              </Button>
            </div>
            {update ? (
              <div className="space-y-1.5 rounded-xl border border-edge bg-surface/40 p-3 text-xs">
                <div className="flex items-center gap-2">
                  {update.state === "available" ? (
                    <Badge tone="warning">Update available</Badge>
                  ) : update.state === "up-to-date" ? (
                    <Badge tone="success">Up to date</Badge>
                  ) : update.state === "error" ? (
                    <Badge tone="danger">Error</Badge>
                  ) : (
                    <Badge>Not configured</Badge>
                  )}
                  <span className="text-muted">
                    current {update.currentVersion}
                    {update.latestVersion ? ` · latest ${update.latestVersion}` : ""}
                  </span>
                </div>
                <p className="leading-relaxed text-muted">{update.message}</p>
                {update.notes ? <p className="rounded-lg bg-bg/60 p-2 leading-relaxed text-muted">{update.notes}</p> : null}
                {update.state === "available" && update.sha256 ? (
                  <Button size="sm" onClick={() => void downloadUpdate()} loading={downloading}>
                    <Download className="h-3.5 w-3.5" /> Download verified installer
                  </Button>
                ) : update.state === "available" ? (
                  <p className="text-[11px] leading-relaxed text-warning">
                    This release does not publish a SHA-256 digest, so COSA NOSTRA refuses to download it.
                  </p>
                ) : null}
              </div>
            ) : null}
          </Card>
        </section>

        <footer className="space-y-1 pb-4 text-center text-[10px] leading-relaxed text-muted/70">
          <p>COSA NOSTRA is licensed GPL-3.0 and includes a fork of Vencord. Not affiliated with Discord Inc.</p>
          <p>Discord is a trademark of Discord Inc. Client modifications may violate Discord's Terms of Service.</p>
        </footer>
      </div>

      {/* Consent */}
      <Modal
        open={consentTarget !== null}
        onClose={() => setConsentTarget(null)}
        title="Install COSA NOSTRA for Discord"
        description="This installs the GPL-3.0 Vencord-compatible fork and adds the COSA NOSTRA panel to Discord."
        footer={
          <>
            <Button variant="ghost" onClick={() => setConsentTarget(null)}>Cancel</Button>
            <Button
              disabled={!consent || busy !== null}
              loading={busy === "install"}
              onClick={() => {
                if (consentTarget) void installAndRestart(consentTarget);
              }}
            >
              <ShieldCheck className="h-4 w-4" /> Install
            </Button>
          </>
        }
      >
        {consentTarget ? (
          <div className="space-y-4 text-sm">
            <p className="text-muted">Discord files that will be handled:</p>
            <p className="break-all rounded-xl border border-edge bg-bg/60 px-3 py-2 font-mono text-[11px] text-lavender">
              {consentTarget.installation.resourcesPath}\app.asar
              <br />+ cosa-nostra.asar
            </p>
            <ul className="space-y-2 text-xs leading-relaxed text-muted">
              <li>• COSA NOSTRA replaces Discord&apos;s app.asar with a stub that loads the COSA NOSTRA fork.</li>
              <li>• The original app.asar is backed up with a SHA-256 checksum, and can be restored.</li>
              <li>• The COSA NOSTRA settings panel and all Vencord plugins become available inside Discord.</li>
              <li>• Discord will be closed and restarted automatically if it is running (unsent messages can be lost).</li>
              <li>• This is experimental and not validated against a live Discord client.</li>
              <li>• Client modifications may violate Discord&apos;s Terms of Service.</li>
            </ul>
            <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-edge bg-surface/60 p-3 text-xs leading-relaxed text-ink">
              <input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} className="mt-0.5 h-4 w-4 accent-[#8B5CF6]" />
              I understand, I have no unsent work in Discord, and I consent to modifying app.asar with a verified backup. Discord will restart automatically.
            </label>
          </div>
        ) : null}
      </Modal>

      {/* Uninstall */}
      <Modal
        open={uninstallTarget !== null}
        onClose={() => setUninstallTarget(null)}
        title="Uninstall COSA NOSTRA from Discord"
        description="The original app.asar is restored and verified, and the COSA NOSTRA asar is removed."
        footer={
          <>
            <Button variant="ghost" onClick={() => setUninstallTarget(null)}>Cancel</Button>
            <Button
              variant="danger"
              loading={busy === "uninstall"}
              onClick={() => {
                if (!uninstallTarget) return;
                void run(
                  "uninstall",
                  async () => {
                    await api.uninstallDiscordFork(uninstallTarget.installationId, forceUninstall);
                    setUninstallTarget(null);
                  },
                  "COSA NOSTRA removed from Discord.",
                );
              }}
            >
              <Trash2 className="h-4 w-4" /> Uninstall
            </Button>
          </>
        }
      >
        <div className="space-y-3 text-sm">
          <p className="leading-relaxed text-muted">
            Discord will be closed if needed. Your plugins and themes stored in the COSA NOSTRA data folder are kept.
          </p>
          <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-danger/30 bg-danger/5 p-3 text-xs leading-relaxed text-ink">
            <input type="checkbox" checked={forceUninstall} onChange={(event) => setForceUninstall(event.target.checked)} className="mt-0.5 h-4 w-4 accent-[#f87171]" />
            Force removal if Discord changed since installation. This can break Discord.
          </label>
        </div>
      </Modal>

      {/* What's new */}
      <Modal
        open={whatsNewOpen}
        onClose={() => void dismissWhatsNew()}
        title={`What's new in COSA NOSTRA ${appInfo.data?.version ?? ""}`}
        description="Cosafy arrives in your Discord settings."
        width="max-w-xl"
        footer={
          <>
            <Button variant="ghost" onClick={() => { void dismissWhatsNew(); navigate("/documentation"); }}>
              <BookOpen className="h-4 w-4" /> Documentation
            </Button>
            <Button onClick={() => void dismissWhatsNew()} loading={savingSeen}>
              Continue
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="relative overflow-hidden rounded-xl border border-brand/25">
            <img src="/brand/banner.png" alt="" className="h-32 w-full object-cover opacity-70" />
            <div className="absolute inset-0 bg-gradient-to-r from-bg via-bg/70 to-transparent" />
            <div className="absolute inset-0 flex items-center gap-3 px-4">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-brand/40 bg-brand/20 text-brand-light">
                <Music2 className="h-5 w-5" />
              </div>
              <div>
                <p className="font-display text-lg font-semibold text-ink">Cosafy</p>
                <p className="text-xs text-muted">Your music, held in the cords.</p>
              </div>
            </div>
          </div>
          <ul className="space-y-1.5 text-xs leading-relaxed text-muted">
            <li>• New Cosafy category in Discord&apos;s COSA NOSTRA settings.</li>
            <li>• Reads public Spotify playlists (name, author, cover).</li>
            <li>• Compact &quot;held in the cords&quot; widget with progress and controls.</li>
            <li>• Persistent Cosafy mini player (beta, Spotify excerpts only).</li>
            <li>• Automatic update check at launch from your GitHub releases.</li>
            <li>• Rope Rain theme plus ready-made theme presets.</li>
            <li>• Customizable COSA NOSTRA splash screen.</li>
            <li>• Installation that survives Discord updates.</li>
          </ul>
          <p className="text-[11px] leading-relaxed text-muted/80">
            Audio playback still requires the Spotify player service. No fake music is ever displayed.
          </p>
        </div>
      </Modal>

      {/* Restart */}
      <Modal
        open={restartTarget !== null}
        onClose={() => setRestartTarget(null)}
        title="Restart Discord"
        description="Discord is force-closed and started again, so the COSA NOSTRA panel is loaded."
        footer={
          <>
            <Button variant="ghost" onClick={() => setRestartTarget(null)}>Cancel</Button>
            <Button
              loading={busy === "restart"}
              onClick={() => {
                if (!restartTarget) return;
                void run(
                  "restart",
                  async () => {
                    await api.restartDiscord(restartTarget.installation.id);
                    setRestartTarget(null);
                  },
                  "Discord restarted.",
                );
              }}
            >
              <Power className="h-4 w-4" /> Restart now
            </Button>
          </>
        }
      >
        <p className="text-sm leading-relaxed text-muted">
          Unsent messages or ongoing calls may be lost. Discord will reopen automatically.
        </p>
      </Modal>
      </main>
    </div>
  );
}
