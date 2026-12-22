import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { AlertTriangle, ExternalLink, MessageSquare, Save, ShieldOff, SlidersHorizontal } from "lucide-react";
import { api } from "../services/api";
import type { Settings } from "../types";
import { useAsync } from "../hooks/useAsync";
import { useToast } from "../components/Toast";
import { CompatibilityBadge } from "../components/CompatibilityBadge";
import {
  Badge,
  Button,
  Card,
  ErrorState,
  Field,
  LoadingBlock,
  PageHeader,
  Select,
  ToggleRow,
} from "../components/ui";

const NATIVE_SETTINGS = [
  { title: "Account & profile", detail: "Avatar, banner, username, presence. Managed by Discord." },
  { title: "Notifications", detail: "Desktop notifications, sounds, per-server overrides. Managed by Discord." },
  { title: "Voice & video", detail: "Input/output devices, camera, noise suppression. Managed by Discord." },
  { title: "Privacy & safety", detail: "Friend requests, direct messages, data usage. Managed by Discord." },
  { title: "Keybinds", detail: "Push-to-talk and navigation shortcuts. Managed by Discord." },
  { title: "Language & region", detail: "Client language and voice region. Managed by Discord." },
];

export function DiscordSettingsPage() {
  const navigate = useNavigate();
  const toast = useToast();
  const settingsQuery = useAsync(api.getSettings, []);
  const profilesQuery = useAsync(api.clientProfiles, []);
  const [draft, setDraft] = useState<Settings | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (settingsQuery.data && !draft) setDraft(settingsQuery.data);
  }, [settingsQuery.data, draft]);

  const profile =
    profilesQuery.data?.find((item) => item.installation.id === draft?.discord.selectedInstallation) ??
    profilesQuery.data?.[0];

  function patchPreferences(patch: Partial<Settings["discordPreferences"]>) {
    setDraft((prev) => (prev ? { ...prev, discordPreferences: { ...prev.discordPreferences, ...patch } } : prev));
  }

  async function save() {
    if (!draft) return;
    setSaving(true);
    try {
      const saved = await api.saveSettings(draft);
      setDraft(saved);
      settingsQuery.setData(saved);
      toast.push("Discord preferences saved. Reload Discord to apply CSS changes.", "success");
    } catch (error) {
      toast.push(error instanceof Error ? error.message : String(error), "error");
    } finally {
      setSaving(false);
    }
  }

  const preferences = draft?.discordPreferences;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Discord Settings"
        subtitle="What COSA NOSTRA can change in Discord, what it cannot, and why. Native Discord settings stay in Discord."
        actions={
          <Button onClick={() => void save()} loading={saving} disabled={!draft}>
            <Save className="h-4 w-4" /> Save preferences
          </Button>
        }
      />

      {settingsQuery.error ? <ErrorState message={settingsQuery.error} onRetry={() => void settingsQuery.reload()} /> : null}
      {!draft && settingsQuery.loading ? <LoadingBlock label="Loading Discord settings…" /> : null}

      {draft && preferences ? (
        <>
          <Card className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <MessageSquare className="h-4 w-4 text-brand-light" />
                <h3 className="font-medium text-ink">Detected client</h3>
              </div>
              <Button size="sm" variant="ghost" onClick={() => navigate("/installation")}>
                Manage installation <ExternalLink className="h-3 w-3" />
              </Button>
            </div>
            {profile ? (
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span className="font-medium text-ink">{profile.installation.branch} {profile.installation.version}</span>
                <Badge tone="brand" className="uppercase">{profile.architecture}</Badge>
                <CompatibilityBadge status={profile.overall} />
              </div>
            ) : (
              <p className="text-sm text-muted">No Discord client detected. Preferences are saved and applied once a supported client is integrated.</p>
            )}
          </Card>

          <Card className="space-y-1">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="h-4 w-4 text-brand-light" />
                <h3 className="font-medium text-ink">COSA NOSTRA cosmetic overrides</h3>
              </div>
              <Badge tone="warning">Partial · CSS-based</Badge>
            </div>
            <p className="mb-2 rounded-xl border border-edge bg-surface/40 px-3 py-2 text-[11px] leading-relaxed text-muted">
              These are <span className="text-ink">not</span> native Discord settings. COSA NOSTRA writes them into the
              loader CSS. They require the core to be installed and Discord to be reloaded, and they use Discord's
              generated class names, which may change after a Discord update.
            </p>

            <Field label={`Font scale (${preferences.fontScale}%)`} hint="80% to 130%. Applied as a root font size override.">
              <input
                type="range"
                min={80}
                max={130}
                step={5}
                value={preferences.fontScale}
                onChange={(event) => patchPreferences({ fontScale: Number(event.target.value) })}
                className="w-full accent-[#8B5CF6]"
              />
            </Field>

            <div className="grid grid-cols-1 gap-3 py-3 md:grid-cols-2">
              <Field label="Message density">
                <Select value={preferences.messageDensity} onChange={(event) => patchPreferences({ messageDensity: event.target.value as "cozy" | "compact" })}>
                  <option value="cozy">Cozy (Discord default)</option>
                  <option value="compact">Compact</option>
                </Select>
              </Field>
            </div>

            <div className="divide-y divide-edge/50">
              <ToggleRow title="Rounded corners" description="Rounds messages, cards and modals." checked={preferences.roundedCorners} onChange={(value) => patchPreferences({ roundedCorners: value })} />
              <ToggleRow title="Reduced motion" description="Disables animations and transitions inside Discord." checked={preferences.reducedMotion} onChange={(value) => patchPreferences({ reducedMotion: value })} />
              <ToggleRow title="Hide avatars" description="Hides avatar images in messages and member lists." checked={preferences.hideAvatars} onChange={(value) => patchPreferences({ hideAvatars: value })} />
              <ToggleRow title="Compact member list" description="Reduces the height of member list entries." checked={preferences.compactMemberList} onChange={(value) => patchPreferences({ compactMemberList: value })} />
            </div>
          </Card>

          <Card className="space-y-3">
            <div className="flex items-center gap-2">
              <ShieldOff className="h-4 w-4 text-danger" />
              <h3 className="font-medium text-ink">Native Discord settings</h3>
              <CompatibilityBadge status="unsupported" />
            </div>
            <p className="text-xs leading-relaxed text-muted">
              COSA NOSTRA does not modify Discord's internal settings, account data, credentials or authentication.
              These categories are intentionally shown read-only instead of offering fake controls.
            </p>
            <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
              {NATIVE_SETTINGS.map((item) => (
                <div key={item.title} className="rounded-xl border border-edge bg-surface/40 px-3 py-2.5">
                  <p className="text-xs font-medium text-ink">{item.title}</p>
                  <p className="mt-0.5 text-[11px] leading-relaxed text-muted">{item.detail}</p>
                </div>
              ))}
            </div>
          </Card>

          {profile ? (
            <Card className="space-y-3">
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 text-warning" />
                <h3 className="font-medium text-ink">Compatibility matrix</h3>
              </div>
              <div className="space-y-2">
                {profile.capabilities.map((capability) => (
                  <div key={capability.id} className="flex flex-wrap items-start justify-between gap-2 rounded-xl border border-edge bg-surface/40 px-3 py-2">
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-ink">{capability.label}</p>
                      <p className="text-[11px] leading-relaxed text-muted">{capability.detail}</p>
                    </div>
                    <CompatibilityBadge status={capability.status} />
                  </div>
                ))}
              </div>
            </Card>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
