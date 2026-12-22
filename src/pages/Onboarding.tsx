import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Monitor,
  Palette,
  Plug,
  Rocket,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { api } from "../services/api";
import type { ClientProfile, Settings } from "../types";
import { useAsync } from "../hooks/useAsync";
import { useToast } from "../components/Toast";
import { CompatibilityBadge } from "../components/CompatibilityBadge";
import { Badge, Button, Card, ErrorState, LoadingBlock, Switch, cn } from "../components/ui";
const STEPS = ["Welcome", "Client", "Detection", "Compatibility", "Theme", "Preferences", "Finish"] as const;
const CHANNELS = [
  { id: "stable", label: "Discord Stable", installId: "discord", match: "Stable" },
  { id: "ptb", label: "Discord PTB", installId: "discordptb", match: "PTB" },
  { id: "canary", label: "Discord Canary", installId: "discordcanary", match: "Canary" },
] as const;

type Channel = (typeof CHANNELS)[number]["id"];

export function OnboardingPage() {
  const navigate = useNavigate();
  const toast = useToast();
  const settingsQuery = useAsync(api.getSettings, []);
  const profilesQuery = useAsync(api.clientProfiles, []);
  const themesQuery = useAsync(api.listThemes, []);
  const [step, setStep] = useState(0);
  const [initialized, setInitialized] = useState(false);
  const [channel, setChannel] = useState<Channel>("stable");
  const [installationId, setInstallationId] = useState<string | null>(null);
  const [themeId, setThemeId] = useState("");
  const [autoUpdate, setAutoUpdate] = useState(true);
  const [launchAtStartup, setLaunchAtStartup] = useState(false);
  const [confirmPermissions, setConfirmPermissions] = useState(true);
  const [finishing, setFinishing] = useState(false);
  const [settings, setSettings] = useState<Settings | null>(null);

  useEffect(() => {
    if (settingsQuery.data && !initialized) {      const loaded = settingsQuery.data;
      setSettings(loaded);
      setChannel(loaded.discord.preferredChannel);
      setInstallationId(loaded.discord.selectedInstallation);
      setAutoUpdate(loaded.general.autoUpdate);
      setLaunchAtStartup(loaded.general.launchOnStartup);
      setConfirmPermissions(loaded.plugins.requirePermissionConfirmation);
      setThemeId(loaded.appearance.themeId);
      setInitialized(true);
    }
  }, [settingsQuery.data, initialized]);

  useEffect(() => {
    if (!themeId && themesQuery.data?.length) {
      setThemeId(themesQuery.data.find((theme) => theme.active)?.meta.id ?? themesQuery.data[0].meta.id);
    }
  }, [themesQuery.data, themeId]);

  const profile: ClientProfile | undefined = profilesQuery.data?.find((item) => item.installation.id === installationId);

  function chooseChannel(next: Channel) {
    setChannel(next);
    const target = CHANNELS.find((entry) => entry.id === next);
    const detected = profilesQuery.data?.find((item) => item.installation.branch === target?.match);
    setInstallationId(detected?.installation.id ?? null);
  }

  async function persist() {
    if (!settings) return;
    const next: Settings = {
      ...settings,
      general: { ...settings.general, onboardingComplete: true, autoUpdate, launchOnStartup: launchAtStartup },
      appearance: themeId ? { ...settings.appearance, themeId } : settings.appearance,
      plugins: { ...settings.plugins, requirePermissionConfirmation: confirmPermissions },
      discord: {
        ...settings.discord,
        preferredChannel: channel,
        selectedInstallation: installationId,
      },
    };
    return next;
  }

  async function finish(applyTheme = true) {
    const next = await persist();
    if (!next) return;
    setFinishing(true);
    try {
      await api.saveSettings(next);
      if (applyTheme && themeId) {
        await api.setActiveTheme(themeId);
      }
      toast.push(applyTheme ? "Welcome to COSA NOSTRA." : "Setup skipped. You can change everything in Settings.", "success");
      navigate("/", { replace: true });
    } catch (error) {
      toast.push(error instanceof Error ? error.message : String(error), "error");
    } finally {
      setFinishing(false);
    }
  }

  const canContinue = step < STEPS.length - 1;

  if (settingsQuery.error) {
    return (
      <div className="flex min-h-screen items-center justify-center p-8">
        <div className="w-full max-w-xl space-y-4">
          <img src="/brand/logo.png" alt="COSA NOSTRA" className="h-16 w-16 rounded-2xl border border-brand/30" />
          <ErrorState message={settingsQuery.error} onRetry={() => void settingsQuery.reload()} />
        </div>
      </div>
    );
  }

  if (!settings || !initialized) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <LoadingBlock label="Preparing COSA NOSTRA…" />
      </div>
    );
  }

  return (
    <div className="h-screen overflow-y-auto bg-bg">
      <div className="relative overflow-hidden border-b border-edge">
        <img src="/brand/banner.png" alt="" className="absolute inset-0 h-full w-full object-cover opacity-35" aria-hidden />
        <div className="absolute inset-0 bg-gradient-to-r from-bg via-bg/80 to-bg/30" aria-hidden />
        <div className="relative mx-auto flex w-full max-w-4xl items-center gap-4 px-8 py-6">
          <img src="/brand/logo.png" alt="COSA NOSTRA" className="h-14 w-14 rounded-2xl border border-brand/40 object-cover shadow-glow" />
          <div>
            <p className="font-display text-xl font-bold tracking-[0.12em] text-ink">WELCOME TO COSA NOSTRA</p>
            <p className="text-sm text-muted">Your Discord. Your Experience.</p>
          </div>
          <Badge tone="brand" className="ml-auto hidden md:inline-flex">First launch</Badge>
        </div>
      </div>

      <div className="mx-auto w-full max-w-4xl flex-1 px-8 py-8">        <ol className="mb-8 flex flex-wrap items-center gap-2 text-[11px]">
          {STEPS.map((label, index) => (
            <li key={label} className="flex items-center gap-2">
              <span
                className={cn(
                  "flex h-6 w-6 items-center justify-center rounded-full border text-[10px] font-semibold",
                  index === step
                    ? "border-brand bg-brand text-white"
                    : index < step
                      ? "border-brand/40 bg-brand/15 text-lavender"
                      : "border-edge bg-surface text-muted",
                )}
              >
                {index < step ? <Check className="h-3 w-3" /> : index + 1}
              </span>
              <span className={index === step ? "text-ink" : "text-muted"}>{label}</span>
              {index < STEPS.length - 1 ? <span className="mx-1 h-px w-4 bg-edge" /> : null}
            </li>
          ))}
        </ol>

        <div className="min-h-[340px]">
          {step === 0 ? (
            <div className="space-y-4">
              <h1 className="font-display text-2xl font-semibold text-ink">A premium home for your Discord customization.</h1>
              <p className="max-w-2xl text-sm leading-relaxed text-muted">
                COSA NOSTRA detects your Discord clients, explains exactly what is compatible, and manages plugins,
                themes, backups and diagnostics locally. Nothing is modified without your consent.
              </p>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                {[
                  { icon: <Monitor className="h-5 w-5" />, title: "Detect", text: "Stable, PTB, Canary and their architecture (Electron or Phoenix/Rust)." },
                  { icon: <ShieldCheck className="h-5 w-5" />, title: "Verify", text: "Compatibility is reported honestly: supported, partial, unsupported or untested." },
                  { icon: <Sparkles className="h-5 w-5" />, title: "Customize", text: "Plugins, themes, a customization studio and safe backups." },
                ].map((item) => (
                  <Card key={item.title} className="space-y-2 p-4">
                    <div className="text-brand-light">{item.icon}</div>
                    <p className="text-sm font-medium text-ink">{item.title}</p>
                    <p className="text-xs leading-relaxed text-muted">{item.text}</p>
                  </Card>
                ))}
              </div>
            </div>
          ) : null}

          {step === 1 ? (
            <div className="space-y-4">
              <h2 className="font-display text-lg font-semibold text-ink">Choose your Discord installation</h2>
              <p className="text-sm text-muted">Stable, PTB and Canary are distribution channels. The architecture is detected separately.</p>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                {CHANNELS.map((entry) => {
                  const detected = profilesQuery.data?.find((item) => item.installation.branch === entry.match);
                  const selected = channel === entry.id;
                  return (
                    <button
                      key={entry.id}
                      onClick={() => chooseChannel(entry.id)}
                      className={cn(
                        "rounded-2xl border p-4 text-left transition",
                        selected ? "border-brand/60 bg-brand/10 shadow-glow" : "border-edge bg-panel/60 hover:border-brand/30",
                      )}
                    >
                      <div className="flex items-center justify-between">
                        <Monitor className="h-5 w-5 text-brand-light" />
                        {selected ? <Check className="h-4 w-4 text-brand-light" /> : null}
                      </div>
                      <p className="mt-3 text-sm font-medium text-ink">{entry.label}</p>
                      <p className="text-[11px] text-muted">{detected ? `Detected ${detected.installation.version}` : "Not detected"}</p>
                      {detected ? <p className="mt-1 text-[10px] uppercase tracking-wider text-muted/70">{detected.architecture}</p> : null}
                    </button>
                  );
                })}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-edge bg-surface/40 px-3 py-2 text-xs text-muted">
                <span>No Discord, or installed elsewhere?</span>
                <Button size="sm" variant="ghost" onClick={() => setInstallationId(null)}>
                  Continue without a client
                </Button>
              </div>
            </div>
          ) : null}

          {step === 2 ? (
            <div className="space-y-4">
              <h2 className="font-display text-lg font-semibold text-ink">Detection result</h2>
              {profile ? (
                <Card className="space-y-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-medium text-ink">{profile.installation.branch} {profile.installation.version}</p>
                    <Badge tone="brand" className="uppercase">{profile.architecture}</Badge>
                    <CompatibilityBadge status={profile.overall} />
                  </div>
                  <p className="break-all font-mono text-[11px] text-muted">{profile.installation.resourcesPath}</p>
                  <div>
                    <p className="label mb-1.5">Evidence</p>
                    <ul className="space-y-1 text-xs text-muted">
                      {profile.evidence.map((item) => (
                        <li key={item} className="flex gap-2"><span className="text-brand-light">•</span>{item}</li>
                      ))}
                    </ul>
                  </div>
                </Card>
              ) : (
                <Card className="text-sm text-muted">
                  No Discord client selected or detected. You can continue in companion mode: plugins, themes,
                  backups and diagnostics still work inside COSA NOSTRA.
                </Card>
              )}
            </div>
          ) : null}

          {step === 3 ? (
            <div className="space-y-3">
              <h2 className="font-display text-lg font-semibold text-ink">Compatibility check</h2>
              <p className="text-sm text-muted">Capabilities are declared explicitly. Nothing is marked supported without verification.</p>
              {profile ? (
                <div className="space-y-2">
                  {profile.capabilities.map((capability) => (
                    <Card key={capability.id} className="flex items-start gap-3 p-3.5">
                      <Plug className="mt-0.5 h-4 w-4 shrink-0 text-brand-light" />
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-sm font-medium text-ink">{capability.label}</p>
                          <CompatibilityBadge status={capability.status} />
                        </div>
                        <p className="text-xs leading-relaxed text-muted">{capability.detail}</p>
                      </div>
                    </Card>
                  ))}
                </div>
              ) : (
                <Card className="text-sm text-muted">Companion mode: the COSA NOSTRA features (plugins, themes, backups, diagnostics) are available without Discord integration.</Card>
              )}
            </div>
          ) : null}

          {step === 4 ? (
            <div className="space-y-4">
              <h2 className="font-display text-lg font-semibold text-ink">Preferred theme</h2>
              <p className="text-sm text-muted">You can change it at any time in Themes or Customization.</p>
              <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                {(themesQuery.data ?? []).map((theme) => (
                  <button
                    key={theme.meta.id}
                    onClick={() => setThemeId(theme.meta.id)}
                    className={cn(
                      "flex items-start gap-3 rounded-xl border p-3.5 text-left transition",
                      themeId === theme.meta.id ? "border-brand/60 bg-brand/10" : "border-edge bg-panel/60 hover:border-brand/30",
                    )}
                  >
                    <Palette className="mt-0.5 h-4 w-4 shrink-0 text-brand-light" />
                    <span className="min-w-0">
                      <span className="flex items-center gap-1.5">
                        <span className="truncate text-sm font-medium text-ink">{theme.meta.name}</span>
                        {theme.meta.builtin ? <Badge tone="brand">Official</Badge> : null}
                      </span>
                      <span className="block truncate text-[11px] text-muted">by {theme.meta.author}</span>
                    </span>
                    {themeId === theme.meta.id ? <Check className="ml-auto h-4 w-4 text-brand-light" /> : null}
                  </button>
                ))}
              </div>
              {themesQuery.data?.length === 0 ? <p className="text-xs text-muted">No theme installed yet; the official theme will be created automatically.</p> : null}
            </div>
          ) : null}

          {step === 5 ? (
            <div className="space-y-4">
              <h2 className="font-display text-lg font-semibold text-ink">Preferences</h2>
              <Card className="divide-y divide-edge/50">
                <PreferenceRow title="Automatic update checks" description="Check the configured feed at launch. Updates are never installed silently." checked={autoUpdate} onChange={setAutoUpdate} />
                <PreferenceRow title="Launch at Windows startup" description="Adds a visible entry to your Windows startup registry. Removable at any time." checked={launchAtStartup} onChange={setLaunchAtStartup} />
                <PreferenceRow title="Confirm plugin permissions" description="Review requested permissions before installing a plugin." checked={confirmPermissions} onChange={setConfirmPermissions} />
              </Card>
            </div>
          ) : null}

          {step === 6 ? (
            <div className="space-y-4">
              <h2 className="font-display text-lg font-semibold text-ink">You are ready.</h2>
              <Card className="space-y-2 text-sm">
                <Summary label="Discord channel" value={CHANNELS.find((entry) => entry.id === channel)?.label ?? channel} />
                <Summary label="Installation" value={profile ? `${profile.installation.branch} ${profile.installation.version}` : "Not selected (companion mode)"} />
                <Summary label="Architecture" value={profile ? profile.architecture : "Not applicable"} />
                <Summary label="Theme" value={(themesQuery.data ?? []).find((theme) => theme.meta.id === themeId)?.meta.name ?? "Default"} />
                <Summary label="Auto update checks" value={autoUpdate ? "Enabled" : "Disabled"} />
              </Card>
              <p className="text-xs leading-relaxed text-muted">
                Discord integration stays experimental and opt-in. You will always be asked before any file is modified.
              </p>
            </div>
          ) : null}
        </div>

        <div className="mt-8 flex items-center justify-between gap-3">
          <div className="flex gap-2">
            <Button variant="ghost" onClick={() => void finish(false)} loading={finishing}>
              Skip for now
            </Button>
            {step > 0 ? (
              <Button variant="secondary" onClick={() => setStep((value) => value - 1)}>
                <ChevronLeft className="h-4 w-4" /> Back
              </Button>
            ) : null}
          </div>
          {step < STEPS.length - 1 ? (
            <Button onClick={() => setStep((value) => value + 1)} disabled={!canContinue}>
              Continue <ChevronRight className="h-4 w-4" />
            </Button>
          ) : (
            <Button onClick={() => void finish(true)} loading={finishing}>
              <Rocket className="h-4 w-4" /> Enter COSA NOSTRA
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

function PreferenceRow({ title, description, checked, onChange }: { title: string; description: string; checked: boolean; onChange: (value: boolean) => void }) {
  return (
    <div className="flex items-center justify-between gap-4 p-3.5">
      <div>
        <p className="text-sm font-medium text-ink">{title}</p>
        <p className="text-[11px] leading-relaxed text-muted">{description}</p>
      </div>
      <Switch checked={checked} onChange={onChange} label={title} />
    </div>
  );
}

function Summary({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-4 border-b border-edge/40 py-1.5 last:border-0">
      <span className="text-xs text-muted">{label}</span>
      <span className="text-right text-sm font-medium text-ink">{value}</span>
    </div>
  );
}
