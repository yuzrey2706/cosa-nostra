import { useMemo, useState } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import {
  ChevronRight,
  FolderInput,
  Puzzle,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  User,
} from "lucide-react";
import { api } from "../services/api";
import type { InstalledPlugin, PluginCategory, PluginManifest } from "../types";
import { categoryLabel, formatBytes, formatDate, initials, permissionLabel } from "../lib/format";
import { useAsync, useDebounced } from "../hooks/useAsync";
import { useToast } from "../components/Toast";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Input,
  KeyValue,
  LoadingBlock,
  Modal,
  PageHeader,
  Select,
  Switch,
} from "../components/ui";

const CATEGORIES: Array<PluginCategory | "all"> = [
  "all",
  "interface",
  "appearance",
  "accessibility",
  "productivity",
  "utilities",
  "notifications",
  "quality-of-life",
];

export function PluginsPage() {
  const toast = useToast();
  const list = useAsync(api.listPlugins, []);
  const settingsQuery = useAsync(api.getSettings, []);
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebounced(search);
  const [category, setCategory] = useState<PluginCategory | "all">("all");
  const [sort, setSort] = useState<"name" | "recent">("name");
  const [installing, setInstalling] = useState(false);
  const [inspecting, setInspecting] = useState(false);
  const [pendingInstall, setPendingInstall] = useState<{ path: string; manifest: PluginManifest } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [details, setDetails] = useState<InstalledPlugin | null>(null);
  const [pendingUninstall, setPendingUninstall] = useState<InstalledPlugin | null>(null);

  const filtered = useMemo(() => {
    const items = (list.data ?? []).filter((plugin) => {
      const matchesSearch =
        !debouncedSearch ||
        `${plugin.manifest.name} ${plugin.manifest.author} ${plugin.manifest.description}`
          .toLowerCase()
          .includes(debouncedSearch.toLowerCase());
      const matchesCategory = category === "all" || plugin.manifest.category === category;
      return matchesSearch && matchesCategory;
    });
    return items.sort((a, b) =>
      sort === "name"
        ? a.manifest.name.localeCompare(b.manifest.name)
        : b.installedAt.localeCompare(a.installedAt),
    );
  }, [list.data, debouncedSearch, category, sort]);

  async function installFromFolder() {
    try {
      const selected = await open({
        directory: true,
        multiple: false,
        title: "Select a plugin folder containing manifest.json and index.js",
      });
      if (typeof selected !== "string") return;
      setInspecting(true);
      const manifest = await api.inspectPlugin(selected);
      if (settingsQuery.data?.plugins.requirePermissionConfirmation ?? true) {
        setPendingInstall({ path: selected, manifest });
      } else {
        await doInstall(selected);
      }
    } catch (error) {
      toast.push(error instanceof Error ? error.message : String(error), "error");
    } finally {
      setInspecting(false);
    }
  }

  async function doInstall(path: string) {
    setInstalling(true);
    try {
      const installed = await api.installPluginFromFolder(path);
      toast.push(`Plugin ${installed.manifest.name} installed.`, "success");
      setPendingInstall(null);
      await list.reload();
    } catch (error) {
      toast.push(error instanceof Error ? error.message : String(error), "error");
    } finally {
      setInstalling(false);
    }
  }

  async function toggle(plugin: InstalledPlugin, enabled: boolean) {
    setBusyId(plugin.manifest.id);
    try {
      await api.setPluginEnabled(plugin.manifest.id, enabled);
      toast.push(`${plugin.manifest.name} ${enabled ? "enabled" : "disabled"}.`, "success");
      await list.reload();
    } catch (error) {
      toast.push(error instanceof Error ? error.message : String(error), "error");
    } finally {
      setBusyId(null);
    }
  }

  async function uninstall() {
    if (!pendingUninstall) return;
    setBusyId(pendingUninstall.manifest.id);
    try {
      await api.uninstallPlugin(pendingUninstall.manifest.id);
      toast.push(`${pendingUninstall.manifest.name} removed.`, "success");
      setPendingUninstall(null);
      await list.reload();
    } catch (error) {
      toast.push(error instanceof Error ? error.message : String(error), "error");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Plugins"
        subtitle="Install, inspect and control extensions. Every plugin is integrity-checked before it can run."
        actions={
          <Button onClick={() => void installFromFolder()} loading={installing || inspecting}>
            <FolderInput className="h-4 w-4" /> Install from folder
          </Button>
        }
      />

      <div className="flex items-start gap-2 rounded-xl border border-brand/20 bg-brand/5 px-3.5 py-2.5 text-[11px] leading-relaxed text-muted">
        <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand-light" />
        Plugins run inside Discord&apos;s renderer as trusted code. Their declared permissions gate the COSA NOSTRA API
        (CSS, DOM, notifications), but this is not a hard sandbox: only install plugins whose author and code you trust.
        COSA NOSTRA never provides filesystem, network, Node.js or Discord token access through its API.
      </div>

      <Card className="flex flex-wrap items-center gap-2 p-3">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
          <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search plugins, authors…" className="pl-9" />
        </div>
        <Select value={category} onChange={(event) => setCategory(event.target.value as PluginCategory | "all")} className="w-[190px]">
          {CATEGORIES.map((value) => (
            <option key={value} value={value}>
              {value === "all" ? "All categories" : categoryLabel(value)}
            </option>
          ))}
        </Select>
        <Select value={sort} onChange={(event) => setSort(event.target.value as "name" | "recent")} className="w-[150px]">
          <option value="name">A → Z</option>
          <option value="recent">Recently installed</option>
        </Select>
        <Badge tone="brand">{filtered.length} shown</Badge>
      </Card>

      {list.loading && !list.data ? <LoadingBlock label="Loading plugins…" /> : null}
      {list.error ? <ErrorState message={list.error} onRetry={() => void list.reload()} /> : null}

      {list.data ? (
        filtered.length === 0 ? (
          <EmptyState
            icon={<Puzzle className="h-5 w-5" />}
            title={list.data.length === 0 ? "No plugins installed" : "No plugin matches your filters"}
            description={
              list.data.length === 0
                ? "Install a plugin from a local folder containing manifest.json and index.js. Marketplace plugins are available from the Marketplace page once a real catalog is configured."
                : "Try another search term or category."
            }
            action={
              list.data.length === 0 ? (
                <Button size="sm" variant="secondary" onClick={() => void installFromFolder()}>
                  <FolderInput className="h-3.5 w-3.5" /> Install from folder
                </Button>
              ) : undefined
            }
          />
        ) : (
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            {filtered.map((plugin) => (
              <Card key={plugin.manifest.id} className="flex flex-col gap-3 p-4">
                <div className="flex items-start gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-brand/25 bg-brand/10 text-sm font-bold text-lavender">
                    {plugin.manifest.icon ?? initials(plugin.manifest.name)}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <p className="truncate font-medium text-ink">{plugin.manifest.name}</p>
                      <Badge>v{plugin.manifest.version}</Badge>
                      {!plugin.integrityOk ? (
                        <Badge tone="danger">
                          <ShieldAlert className="h-3 w-3" /> Modified
                        </Badge>
                      ) : null}
                    </div>
                    <p className="flex items-center gap-1 text-[11px] text-muted">
                      <User className="h-3 w-3" /> {plugin.manifest.author} · {categoryLabel(plugin.manifest.category)}
                    </p>
                  </div>
                  <Switch checked={plugin.enabled} onChange={(value) => void toggle(plugin, value)} disabled={busyId === plugin.manifest.id || !plugin.integrityOk} label={`Enable ${plugin.manifest.name}`} />
                </div>

                <p className="line-clamp-2 text-xs leading-relaxed text-muted">{plugin.manifest.description || "No description provided."}</p>

                <div className="flex flex-wrap gap-1">
                  {plugin.manifest.permissions.length === 0 ? (
                    <span className="chip">No permissions</span>
                  ) : (
                    plugin.manifest.permissions.map((permission) => (
                      <span key={permission} className="chip">
                        {permissionLabel(permission)}
                      </span>
                    ))
                  )}
                </div>

                <div className="mt-auto flex items-center justify-between border-t border-edge/60 pt-2.5">
                  <span className="text-[10px] text-muted/80">
                    {formatBytes(plugin.size)} · {plugin.source} · {formatDate(plugin.installedAt)}
                  </span>
                  <div className="flex items-center gap-1">
                    <Button size="sm" variant="ghost" onClick={() => setDetails(plugin)}>
                      Details <ChevronRight className="h-3 w-3" />
                    </Button>
                    <Button size="sm" variant="ghost" className="text-danger hover:text-danger" onClick={() => setPendingUninstall(plugin)} aria-label={`Remove ${plugin.manifest.name}`}>
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              </Card>
            ))}
          </div>
        )
      ) : null}

      <Modal open={details !== null} onClose={() => setDetails(null)} title={details?.manifest.name ?? "Plugin"} description={details ? `v${details.manifest.version} by ${details.manifest.author}` : undefined} width="max-w-xl">
        {details ? (
          <div className="space-y-4 text-sm">
            <p className="leading-relaxed text-muted">{details.manifest.description || "No description provided."}</p>
            <div>
              <p className="label mb-1.5">Permissions</p>
              {details.manifest.permissions.length === 0 ? (
                <p className="text-xs text-muted">This plugin requests no permissions.</p>
              ) : (
                <ul className="space-y-1 text-xs text-muted">
                  {details.manifest.permissions.map((permission) => (
                    <li key={permission} className="flex items-center gap-2">
                      <ShieldCheck className="h-3.5 w-3.5 text-brand-light" /> {permissionLabel(permission)} <span className="font-mono text-[10px] text-muted/60">({permission})</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div className="rounded-xl border border-edge bg-surface/50 p-3">
              <KeyValue label="Identifier"><span className="font-mono text-xs">{details.manifest.id}</span></KeyValue>
              <KeyValue label="Source">{details.source}</KeyValue>
              <KeyValue label="Installed">{formatDate(details.installedAt)}</KeyValue>
              <KeyValue label="Size">{formatBytes(details.size)}</KeyValue>
              <KeyValue label="Integrity">{details.integrityOk ? <span className="text-success">verified</span> : <span className="text-danger">modified on disk</span>}</KeyValue>
              <KeyValue label="SHA-256"><span className="font-mono text-[10px]">{details.integrity.slice(0, 24)}…</span></KeyValue>
            </div>
            {details.manifest.changelog.length > 0 ? (
              <div>
                <p className="label mb-1.5">Changelog</p>
                <ul className="space-y-2 text-xs text-muted">
                  {details.manifest.changelog.map((entry) => (
                    <li key={entry.version}>
                      <span className="font-semibold text-ink">v{entry.version}</span> — {entry.notes}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
        ) : null}
      </Modal>

      <Modal
        open={pendingInstall !== null}
        onClose={() => setPendingInstall(null)}
        title="Review plugin permissions"
        description="Nothing has been installed yet. Check what this plugin can do."
        width="max-w-xl"
        footer={
          <>
            <Button variant="ghost" onClick={() => setPendingInstall(null)}>Cancel</Button>
            <Button loading={installing} onClick={() => pendingInstall && void doInstall(pendingInstall.path)}>
              <ShieldCheck className="h-4 w-4" /> Install plugin
            </Button>
          </>
        }
      >
        {pendingInstall ? (
          <div className="space-y-4 text-sm">
            <div className="flex items-start gap-3 rounded-xl border border-edge bg-surface/50 p-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-brand/25 bg-brand/10 text-sm font-bold text-lavender">
                {initials(pendingInstall.manifest.name)}
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <p className="font-medium text-ink">{pendingInstall.manifest.name}</p>
                  <Badge>v{pendingInstall.manifest.version}</Badge>
                </div>
                <p className="text-[11px] text-muted">by {pendingInstall.manifest.author} · {categoryLabel(pendingInstall.manifest.category)}</p>
                <p className="mt-1 text-xs leading-relaxed text-muted">{pendingInstall.manifest.description || "No description."}</p>
              </div>
            </div>
            <div>
              <p className="label mb-1.5">Requested permissions</p>
              {pendingInstall.manifest.permissions.length === 0 ? (
                <p className="flex items-center gap-1.5 text-xs text-muted"><ShieldCheck className="h-3.5 w-3.5 text-success" /> No permissions requested.</p>
              ) : (
                <ul className="space-y-1 text-xs text-muted">
                  {pendingInstall.manifest.permissions.map((permission) => (
                    <li key={permission} className="flex items-center gap-2">
                      <ShieldCheck className="h-3.5 w-3.5 text-brand-light" /> {permissionLabel(permission)}
                      <span className="font-mono text-[10px] text-muted/60">({permission})</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div className="flex items-start gap-2 rounded-xl border border-warning/25 bg-warning/5 p-3 text-[11px] leading-relaxed text-warning/90">
              <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              Plugins run as trusted code inside Discord&apos;s renderer. Permissions gate the COSA NOSTRA API, not
              everything the code could do. Install only plugins you trust.
            </div>
            <p className="break-all font-mono text-[10px] text-muted/70">{pendingInstall.path}</p>
          </div>
        ) : null}
      </Modal>

      <Modal
        open={pendingUninstall !== null}
        onClose={() => setPendingUninstall(null)}
        title="Remove plugin"
        description="The plugin folder and its configuration entry will be deleted."
        footer={
          <>
            <Button variant="ghost" onClick={() => setPendingUninstall(null)}>Cancel</Button>
            <Button variant="danger" loading={busyId === pendingUninstall?.manifest.id} onClick={() => void uninstall()}>
              <Trash2 className="h-4 w-4" /> Remove
            </Button>
          </>
        }
      >
        <p className="text-sm text-muted">
          Remove <span className="font-medium text-ink">{pendingUninstall?.manifest.name}</span>? This cannot be undone,
          but a backup can restore it.
        </p>
      </Modal>
    </div>
  );
}
