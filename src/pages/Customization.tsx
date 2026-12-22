import { useEffect, useState } from "react";
import { Check, Paintbrush, RotateCcw, Save, SlidersHorizontal } from "lucide-react";
import { api } from "../services/api";
import type { CssValidation, Settings } from "../types";
import { hexToRgbChannels } from "../lib/format";
import { useAsync, useDebounced } from "../hooks/useAsync";
import { useToast } from "../components/Toast";
import { CssEditor } from "../components/CssEditor";
import { ThemePreview } from "../components/ThemePreview";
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
  cn,
} from "../components/ui";

const ACCENTS = ["#8B5CF6", "#B99AFF", "#D8C6FF", "#7C3AED", "#A78BFA", "#C084FC"];

const TOKENS = [
  { name: "Background", value: "#08070D" },
  { name: "Surface", value: "#100D18" },
  { name: "Panel", value: "#171222" },
  { name: "Elevated", value: "#20182E" },
  { name: "Brand", value: "#8B5CF6" },
  { name: "Lavender", value: "#D8C6FF" },
  { name: "Border", value: "#30243F" },
];

export function CustomizationPage() {
  const toast = useToast();
  const settingsQuery = useAsync(api.getSettings, []);
  const themesQuery = useAsync(api.listThemes, []);
  const [draft, setDraft] = useState<Settings | null>(null);
  const [saving, setSaving] = useState(false);

  const [cssThemeId, setCssThemeId] = useState("");
  const [css, setCss] = useState("");
  const [validation, setValidation] = useState<CssValidation | null>(null);
  const [cssSaving, setCssSaving] = useState(false);
  const previewCss = useDebounced(css, 350);

  useEffect(() => {
    if (settingsQuery.data && !draft) setDraft(settingsQuery.data);
  }, [settingsQuery.data, draft]);

  useEffect(() => {
    if (!cssThemeId && themesQuery.data?.length) {
      setCssThemeId(themesQuery.data.find((theme) => theme.active)?.meta.id ?? themesQuery.data[0].meta.id);
    }
  }, [themesQuery.data, cssThemeId]);

  useEffect(() => {
    if (!cssThemeId) return;
    let cancelled = false;
    api
      .readThemeCss(cssThemeId)
      .then((content) => {
        if (!cancelled) {
          setCss(content);
          setValidation(null);
        }
      })
      .catch((error) => toast.push(error instanceof Error ? error.message : String(error), "error"));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cssThemeId]);

  // Live preview of the appearance settings across the whole application.
  useEffect(() => {
    if (!draft) return;
    const root = document.documentElement;
    root.style.setProperty("--cn-brand", draft.appearance.accent);
    const channels = hexToRgbChannels(draft.appearance.accent);
    if (channels) root.style.setProperty("--cn-brand-rgb", channels);
    root.dataset.density = draft.appearance.density;
    root.dataset.animations = draft.appearance.animations ? "on" : "off";
    root.dataset.transparency = draft.appearance.transparency ? "on" : "off";
  }, [draft]);

  async function saveAppearance() {
    if (!draft) return;
    setSaving(true);
    try {
      const saved = await api.saveSettings(draft);
      setDraft(saved);
      toast.push("Appearance saved.", "success");
    } catch (error) {
      toast.push(error instanceof Error ? error.message : String(error), "error");
    } finally {
      setSaving(false);
    }
  }

  async function resetConfiguration() {
    try {
      const defaults = await api.resetSettings();
      setDraft(defaults);
      await themesQuery.reload();
      toast.push("Configuration reset to defaults.", "success");
    } catch (error) {
      toast.push(error instanceof Error ? error.message : String(error), "error");
    }
  }

  async function chooseTheme(themeId: string) {
    if (!draft) return;
    setDraft({ ...draft, appearance: { ...draft.appearance, themeId } });
    try {
      await api.setActiveTheme(themeId);
      await themesQuery.reload();
      toast.push("Active theme updated.", "success");
    } catch (error) {
      toast.push(error instanceof Error ? error.message : String(error), "error");
    }
  }

  async function saveCss() {
    if (!cssThemeId) return;
    setCssSaving(true);
    try {
      const result = await api.validateCss(css);
      setValidation(result);
      if (!result.valid) {
        toast.push("Fix the CSS errors before saving.", "error");
        return;
      }
      await api.saveThemeCss(cssThemeId, css);
      toast.push("Stylesheet saved.", "success");
      await themesQuery.reload();
    } catch (error) {
      toast.push(error instanceof Error ? error.message : String(error), "error");
    } finally {
      setCssSaving(false);
    }
  }

  async function resetCss() {
    try {
      const builtin = await api.readThemeCss("cosa-nostra");
      setCss(builtin);
      setValidation(await api.validateCss(builtin));
    } catch (error) {
      toast.push(error instanceof Error ? error.message : String(error), "error");
    }
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Customization"
        subtitle="Tune COSA NOSTRA's appearance and edit the CSS that is applied to your Discord client."
        actions={
          <Button variant="secondary" onClick={() => void resetConfiguration()}>
            <RotateCcw className="h-4 w-4" /> Reset configuration
          </Button>
        }
      />

      {settingsQuery.error ? <ErrorState message={settingsQuery.error} onRetry={() => void settingsQuery.reload()} /> : null}
      {!draft && settingsQuery.loading ? <LoadingBlock label="Loading customization…" /> : null}

      {draft ? (
        <>
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-[1.2fr_1fr]">
            <Card className="space-y-1">
              <div className="mb-3 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <SlidersHorizontal className="h-4 w-4 text-brand-light" />
                  <h3 className="font-medium text-ink">Application appearance</h3>
                </div>
                <Button size="sm" onClick={() => void saveAppearance()} loading={saving}>
                  <Save className="h-3.5 w-3.5" /> Save
                </Button>
              </div>

              <Field label="Discord theme" hint="Applied by the loader to Discord. The application preview stays COSA NOSTRA-branded.">
                <Select value={draft.appearance.themeId} onChange={(event) => void chooseTheme(event.target.value)}>
                  {(themesQuery.data ?? []).map((theme) => (
                    <option key={theme.meta.id} value={theme.meta.id}>
                      {theme.meta.name} {theme.meta.builtin ? "(official)" : ""}
                    </option>
                  ))}
                </Select>
              </Field>

              <div className="py-3.5">
                <p className="mb-2 text-xs font-semibold uppercase tracking-[0.12em] text-muted">Accent colour</p>
                <div className="flex flex-wrap items-center gap-2">
                  {ACCENTS.map((accent) => (
                    <button
                      key={accent}
                      onClick={() => setDraft({ ...draft, appearance: { ...draft.appearance, accent } })}
                      className={cn(
                        "flex h-9 w-9 items-center justify-center rounded-xl border transition",
                        draft.appearance.accent.toLowerCase() === accent.toLowerCase()
                          ? "border-white/70 shadow-glow"
                          : "border-transparent hover:border-white/30",
                      )}
                      style={{ backgroundColor: accent }}
                      aria-label={`Accent ${accent}`}
                    >
                      {draft.appearance.accent.toLowerCase() === accent.toLowerCase() ? <Check className="h-4 w-4 text-[#170b2c]" /> : null}
                    </button>
                  ))}
                  <label className="ml-1 flex items-center gap-2 text-xs text-muted">
                    Custom
                    <input
                      type="color"
                      value={draft.appearance.accent}
                      onChange={(event) => setDraft({ ...draft, appearance: { ...draft.appearance, accent: event.target.value } })}
                      className="h-8 w-10 cursor-pointer rounded border border-edge bg-transparent"
                    />
                  </label>
                </div>
              </div>

              <Field label="Interface density">
                <Select value={draft.appearance.density} onChange={(event) => setDraft({ ...draft, appearance: { ...draft.appearance, density: event.target.value as "comfortable" | "compact" } })}>
                  <option value="comfortable">Comfortable</option>
                  <option value="compact">Compact</option>
                </Select>
              </Field>

              <div className="divide-y divide-edge/50">
                <ToggleRow title="Animations" description="Smooth page transitions and micro-interactions. Disabled automatically if Windows requests reduced motion." checked={draft.appearance.animations} onChange={(value) => setDraft({ ...draft, appearance: { ...draft.appearance, animations: value } })} />
                <ToggleRow title="Transparency" description="Use translucent panels for a layered desktop look." checked={draft.appearance.transparency} onChange={(value) => setDraft({ ...draft, appearance: { ...draft.appearance, transparency: value } })} />
              </div>
            </Card>

            <Card className="space-y-4">
              <div className="flex items-center gap-2">
                <Paintbrush className="h-4 w-4 text-brand-light" />
                <h3 className="font-medium text-ink">Design tokens</h3>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {TOKENS.map((token) => (
                  <div key={token.name} className="flex items-center gap-2 rounded-lg border border-edge/70 bg-surface/50 px-2.5 py-2">
                    <span className="h-5 w-5 shrink-0 rounded-md border border-white/10" style={{ backgroundColor: token.value }} />
                    <div className="min-w-0">
                      <p className="truncate text-[11px] text-ink">{token.name}</p>
                      <p className="font-mono text-[10px] text-muted">{token.value}</p>
                    </div>
                  </div>
                ))}
              </div>
              <div className="rounded-xl border border-edge bg-surface/40 p-3 text-[11px] leading-relaxed text-muted">
                Accent, density, animation and transparency preferences apply instantly and are stored in
                <span className="font-mono"> settings.json</span>.
              </div>
            </Card>
          </div>

          <Card className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-medium text-ink">Custom CSS editor</h3>
                <p className="text-xs text-muted">Edit the stylesheet of an installed theme. Validation runs in the backend.</p>
              </div>
              <div className="flex items-center gap-2">
                <Select value={cssThemeId} onChange={(event) => setCssThemeId(event.target.value)} className="w-[230px]">
                  {(themesQuery.data ?? []).map((theme) => (
                    <option key={theme.meta.id} value={theme.meta.id}>
                      {theme.meta.name}
                    </option>
                  ))}
                </Select>
                <Badge tone="brand">Live preview</Badge>
              </div>
            </div>
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
              <CssEditor value={css} onChange={setCss} validation={validation} onValidate={() => void api.validateCss(css).then(setValidation).catch((error) => toast.push(String(error), "error"))} onSave={() => void saveCss()} saving={cssSaving} onReset={() => void resetCss()} height={300} />
              <div className="space-y-2">
                <p className="text-xs font-semibold uppercase tracking-[0.12em] text-muted">Preview</p>
                <ThemePreview css={previewCss} height={300} />
              </div>
            </div>
          </Card>
        </>
      ) : null}
    </div>
  );
}
