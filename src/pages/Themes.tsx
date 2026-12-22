import { useState } from "react";
import { open, save } from "@tauri-apps/plugin-dialog";
import {
  CheckCircle2,
  Download,
  Eye,
  Palette,
  Pencil,
  Plus,
  Sparkles,
  Star,
  Trash2,
  Upload,
} from "lucide-react";
import { api } from "../services/api";
import type { CssValidation, InstalledTheme } from "../types";
import { formatBytes, formatDate } from "../lib/format";
import { useAsync } from "../hooks/useAsync";
import { useToast } from "../components/Toast";
import { CssEditor } from "../components/CssEditor";
import { ThemePreview } from "../components/ThemePreview";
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
  PageHeader,
  Textarea,
} from "../components/ui";

const DEFAULT_CSS = `/* My COSA NOSTRA theme */
:root {
  --brand: #8b5cf6;
}

.channel.active {
  background: rgba(139, 92, 246, 0.18);
}
`;

export function ThemesPage() {
  const toast = useToast();
  const themes = useAsync(api.listThemes, []);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [preview, setPreview] = useState<InstalledTheme | null>(null);
  const [previewCss, setPreviewCss] = useState("");

  const [editing, setEditing] = useState<InstalledTheme | null>(null);
  const [editorCss, setEditorCss] = useState("");
  const [validation, setValidation] = useState<CssValidation | null>(null);
  const [saving, setSaving] = useState(false);

  const [createOpen, setCreateOpen] = useState(false);
  const [draft, setDraft] = useState({ name: "", author: "", description: "", css: DEFAULT_CSS });
  const [creating, setCreating] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<InstalledTheme | null>(null);
  const [importing, setImporting] = useState(false);

  async function activate(theme: InstalledTheme) {
    setBusyId(theme.meta.id);
    try {
      await api.setActiveTheme(theme.meta.id);
      toast.push(`${theme.meta.name} is now the active theme.`, "success");
      await themes.reload();
    } catch (error) {
      toast.push(error instanceof Error ? error.message : String(error), "error");
    } finally {
      setBusyId(null);
    }
  }

  async function favorite(theme: InstalledTheme) {
    try {
      await api.toggleThemeFavorite(theme.meta.id);
      await themes.reload();
    } catch (error) {
      toast.push(error instanceof Error ? error.message : String(error), "error");
    }
  }

  async function openPreview(theme: InstalledTheme) {
    setPreview(theme);
    setPreviewCss("");
    try {
      setPreviewCss(await api.readThemeCss(theme.meta.id));
    } catch (error) {
      toast.push(error instanceof Error ? error.message : String(error), "error");
    }
  }

  async function openEditor(theme: InstalledTheme) {
    setEditing(theme);
    setValidation(null);
    try {
      const css = await api.readThemeCss(theme.meta.id);
      setEditorCss(css);
      setValidation(await api.validateCss(css));
    } catch (error) {
      toast.push(error instanceof Error ? error.message : String(error), "error");
    }
  }

  async function validate(css: string): Promise<CssValidation | null> {
    try {
      const result = await api.validateCss(css);
      setValidation(result);
      return result;
    } catch (error) {
      toast.push(error instanceof Error ? error.message : String(error), "error");
      return null;
    }
  }

  async function saveEditor() {
    if (!editing) return;
    const result = await validate(editorCss);
    if (result && !result.valid) {
      toast.push("Fix the CSS errors before saving.", "error");
      return;
    }
    setSaving(true);
    try {
      await api.saveThemeCss(editing.meta.id, editorCss);
      toast.push("Theme saved.", "success");
      setEditing(null);
      await themes.reload();
    } catch (error) {
      toast.push(error instanceof Error ? error.message : String(error), "error");
    } finally {
      setSaving(false);
    }
  }

  async function resetEditor() {
    try {
      const builtin = await api.readThemeCss("cosa-nostra");
      setEditorCss(builtin);
      await validate(builtin);
    } catch (error) {
      toast.push(error instanceof Error ? error.message : String(error), "error");
    }
  }

  async function createTheme() {
    if (!draft.name.trim()) {
      toast.push("Give your theme a name.", "error");
      return;
    }
    const result = await validate(draft.css);
    if (result && !result.valid) {
      toast.push("Fix the CSS errors before creating the theme.", "error");
      return;
    }
    setCreating(true);
    try {
      const created = await api.createTheme(draft.name, draft.author, draft.description, draft.css);
      toast.push(`Theme ${created.meta.name} created.`, "success");
      setCreateOpen(false);
      setDraft({ name: "", author: "", description: "", css: DEFAULT_CSS });
      setValidation(null);
      await themes.reload();
    } catch (error) {
      toast.push(error instanceof Error ? error.message : String(error), "error");
    } finally {
      setCreating(false);
    }
  }

  async function importTheme() {
    try {
      const selected = await open({ multiple: false, filters: [{ name: "CSS theme", extensions: ["css"] }] });
      if (typeof selected !== "string") return;
      setImporting(true);
      const imported = await api.importTheme(selected);
      toast.push(`Imported ${imported.meta.name}.`, "success");
      await themes.reload();
    } catch (error) {
      toast.push(error instanceof Error ? error.message : String(error), "error");
    } finally {
      setImporting(false);
    }
  }

  async function exportTheme(theme: InstalledTheme) {
    try {
      const destination = await save({
        title: "Export theme",
        defaultPath: `${theme.meta.name.replace(/[^\w.-]+/g, "-")}.css`,
        filters: [{ name: "CSS theme", extensions: ["css"] }],
      });
      if (typeof destination !== "string") return;
      setBusyId(theme.meta.id);
      await api.exportThemeCss(theme.meta.id, destination);
      toast.push("Theme exported.", "success");
    } catch (error) {
      toast.push(error instanceof Error ? error.message : String(error), "error");
    } finally {
      setBusyId(null);
    }
  }

  async function removeTheme() {
    if (!deleteTarget) return;
    setBusyId(deleteTarget.meta.id);
    try {
      await api.deleteTheme(deleteTarget.meta.id);
      toast.push("Theme deleted.", "success");
      setDeleteTarget(null);
      await themes.reload();
    } catch (error) {
      toast.push(error instanceof Error ? error.message : String(error), "error");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Themes"
        subtitle="Manage CSS themes for Discord with sandboxed previews, validation and a full editor."
        actions={
          <>
            <Button variant="secondary" onClick={() => void importTheme()} loading={importing}>
              <Upload className="h-4 w-4" /> Import CSS
            </Button>
            <Button onClick={() => { setValidation(null); setCreateOpen(true); }}>
              <Plus className="h-4 w-4" /> New theme
            </Button>
          </>
        }
      />

      {themes.loading && !themes.data ? <LoadingBlock label="Loading themes…" /> : null}
      {themes.error ? <ErrorState message={themes.error} onRetry={() => void themes.reload()} /> : null}

      {themes.data ? (
        themes.data.length === 0 ? (
          <EmptyState icon={<Palette className="h-5 w-5" />} title="No themes" description="Create your first theme to customize Discord." action={<Button onClick={() => setCreateOpen(true)}>Create a theme</Button>} />
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
            {themes.data.map((theme) => (
              <Card key={theme.meta.id} className="flex flex-col gap-3 p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-start gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-brand/25 bg-gradient-to-br from-brand/25 to-elevated text-brand-light">
                      <Palette className="h-5 w-5" />
                    </div>
                    <div className="min-w-0">
                      <p className="truncate font-medium text-ink">{theme.meta.name}</p>
                      <p className="truncate text-[11px] text-muted">by {theme.meta.author} · v{theme.meta.version}</p>
                    </div>
                  </div>
                  <button onClick={() => void favorite(theme)} className="rounded-lg p-1.5 text-muted transition hover:bg-elevated hover:text-warning" aria-label="Toggle favorite">
                    <Star className={theme.meta.favorite ? "h-4 w-4 fill-warning text-warning" : "h-4 w-4"} />
                  </button>
                </div>

                <p className="line-clamp-2 text-xs leading-relaxed text-muted">{theme.meta.description || "No description."}</p>

                <div className="flex flex-wrap gap-1">
                  {theme.active ? <Badge tone="success"><CheckCircle2 className="h-3 w-3" /> Active</Badge> : null}
                  {theme.meta.builtin ? <Badge tone="brand"><Sparkles className="h-3 w-3" /> Official</Badge> : null}
                  <Badge>{formatBytes(theme.meta.size)}</Badge>
                </div>

                <div className="mt-auto flex items-center justify-between border-t border-edge/60 pt-2.5">
                  <span className="text-[10px] text-muted/80">{formatDate(theme.meta.updatedAt)}</span>
                  <div className="flex items-center gap-1">
                    <Button size="sm" variant="ghost" onClick={() => void openPreview(theme)} aria-label="Preview"><Eye className="h-3.5 w-3.5" /></Button>
                    <Button size="sm" variant="ghost" onClick={() => void openEditor(theme)} aria-label="Edit"><Pencil className="h-3.5 w-3.5" /></Button>
                    {!theme.active ? (
                      <Button size="sm" variant="secondary" loading={busyId === theme.meta.id} onClick={() => void activate(theme)}>Activate</Button>
                    ) : null}
                    <Button size="sm" variant="ghost" onClick={() => void exportTheme(theme)} aria-label="Export theme"><Download className="h-3.5 w-3.5" /></Button>
                    {!theme.meta.builtin ? (
                      <Button size="sm" variant="ghost" className="text-danger hover:text-danger" onClick={() => setDeleteTarget(theme)} aria-label="Delete"><Trash2 className="h-3.5 w-3.5" /></Button>
                    ) : null}
                  </div>
                </div>
              </Card>
            ))}
          </div>
        )
      ) : null}

      {/* Preview */}
      <Modal open={preview !== null} onClose={() => setPreview(null)} title={preview?.meta.name ?? "Preview"} description="Sandboxed preview: scripts and network access are blocked." width="max-w-2xl">
        {previewCss ? <ThemePreview css={previewCss} height={300} /> : <LoadingBlock label="Rendering theme…" />}
        <p className="mt-3 text-[11px] leading-relaxed text-muted">
          The preview approximates Discord&apos;s interface. Selectors that rely on Discord&apos;s generated class names may
          only fully apply inside the real client.
        </p>
      </Modal>

      {/* Editor */}
      <Modal open={editing !== null} onClose={() => setEditing(null)} title={`Edit ${editing?.meta.name ?? ""}`} description="Validated before saving. @import and executable CSS constructs are rejected." width="max-w-3xl">
        <CssEditor value={editorCss} onChange={setEditorCss} validation={validation} onValidate={() => void validate(editorCss)} onSave={() => void saveEditor()} saving={saving} onReset={() => void resetEditor()} height={340} />
      </Modal>

      {/* Create */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create a theme"
        description="A new CSS theme stored in your COSA NOSTRA data folder."
        width="max-w-3xl"
        footer={
          <>
            <Button variant="ghost" onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button loading={creating} onClick={() => void createTheme()}><Plus className="h-4 w-4" /> Create theme</Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <Field label="Name">
              <Input value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} placeholder="Midnight Violet" maxLength={80} />
            </Field>
            <Field label="Author">
              <Input value={draft.author} onChange={(event) => setDraft({ ...draft, author: event.target.value })} placeholder="Your name" maxLength={80} />
            </Field>
          </div>
          <Field label="Description">
            <Textarea rows={2} value={draft.description} onChange={(event) => setDraft({ ...draft, description: event.target.value })} placeholder="What does this theme change?" className="font-sans text-sm" />
          </Field>
          <Field label="Stylesheet">
            <CssEditor value={draft.css} onChange={(css) => setDraft({ ...draft, css })} validation={validation} onValidate={() => void validate(draft.css)} height={260} />
          </Field>
          {draft.css ? <ThemePreview css={draft.css} height={220} /> : null}
        </div>
      </Modal>

      {/* Delete */}
      <Modal
        open={deleteTarget !== null}
        onClose={() => setDeleteTarget(null)}
        title="Delete theme"
        description="The CSS file will be permanently removed from your data folder."
        footer={
          <>
            <Button variant="ghost" onClick={() => setDeleteTarget(null)}>Cancel</Button>
            <Button variant="danger" loading={busyId === deleteTarget?.meta.id} onClick={() => void removeTheme()}><Trash2 className="h-4 w-4" /> Delete</Button>
          </>
        }
      >
        <p className="text-sm text-muted">
          Delete <span className="font-medium text-ink">{deleteTarget?.meta.name}</span>? If it is active, COSA NOSTRA
          switches back to the official theme.
        </p>
      </Modal>
    </div>
  );
}
