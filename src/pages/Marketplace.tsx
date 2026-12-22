import { useMemo, useState } from "react";
import {
  Download,
  Flag,
  LayoutGrid,
  Palette,
  Puzzle,
  Search,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import { api } from "../services/api";
import type { MarketplaceItem } from "../types";
import { categoryLabel, permissionLabel } from "../lib/format";
import { useAsync, useDebounced } from "../hooks/useAsync";
import { useToast } from "../components/Toast";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Field,
  Input,
  KeyValue,
  LoadingBlock,
  Modal,
  PageHeader,
  Select,
  Textarea,
} from "../components/ui";

export function MarketplacePage() {
  const toast = useToast();
  const catalog = useAsync(api.marketplaceCatalog, []);
  const [kind, setKind] = useState<"all" | "plugin" | "theme">("all");
  const [search, setSearch] = useState("");
  const debounced = useDebounced(search);
  const [selected, setSelected] = useState<MarketplaceItem | null>(null);
  const [installing, setInstalling] = useState<string | null>(null);
  const [reportTarget, setReportTarget] = useState<MarketplaceItem | null>(null);
  const [reportReason, setReportReason] = useState("");
  const [reporting, setReporting] = useState(false);

  const items = useMemo(() => {
    return (catalog.data?.items ?? []).filter((item) => {
      const matchesKind = kind === "all" || item.kind === kind;
      const matchesSearch =
        !debounced || `${item.name} ${item.author} ${item.description}`.toLowerCase().includes(debounced.toLowerCase());
      return matchesKind && matchesSearch;
    });
  }, [catalog.data, kind, debounced]);

  const hasSamples = (catalog.data?.items ?? []).some((item) => item.source === "local-sample");

  async function install(item: MarketplaceItem) {
    setInstalling(item.id);
    try {
      const message = await api.marketplaceInstall(item.id);
      toast.push(message, "success");
      await catalog.reload();
    } catch (error) {
      toast.push(error instanceof Error ? error.message : String(error), "error");
    } finally {
      setInstalling(null);
    }
  }

  async function submitReport() {
    if (!reportTarget) return;
    setReporting(true);
    try {
      await api.marketplaceReport(reportTarget.id, reportReason);
      toast.push("Report saved locally for review.", "success");
      setReportTarget(null);
      setReportReason("");
    } catch (error) {
      toast.push(error instanceof Error ? error.message : String(error), "error");
    } finally {
      setReporting(false);
    }
  }

  return (
    <div className="space-y-5">
      <PageHeader title="Marketplace" subtitle="Discover plugins and themes. Content is only shown when it comes from a real configured catalog." />

      {hasSamples ? (
        <div className="flex items-start gap-2 rounded-xl border border-warning/25 bg-warning/5 px-3.5 py-2.5 text-[11px] leading-relaxed text-warning/90">
          <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          The bundled catalog is development sample content, clearly labeled and not installable. Set a real
          marketplace URL in Settings to browse published items.
        </div>
      ) : null}

      <Card className="flex flex-wrap items-center gap-2 p-3">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
          <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search the marketplace…" className="pl-9" />
        </div>
        <Select value={kind} onChange={(event) => setKind(event.target.value as typeof kind)} className="w-[160px]">
          <option value="all">Everything</option>
          <option value="plugin">Plugins</option>
          <option value="theme">Themes</option>
        </Select>
        <Badge tone="brand">{items.length} items</Badge>
      </Card>

      {catalog.loading && !catalog.data ? <LoadingBlock label="Loading marketplace…" /> : null}
      {catalog.error ? <ErrorState message={catalog.error} onRetry={() => void catalog.reload()} /> : null}

      {catalog.data ? (
        items.length === 0 ? (
          <EmptyState icon={<LayoutGrid className="h-5 w-5" />} title="Nothing here yet" description="No marketplace item matches your filters." />
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
            {items.map((item) => (
              <Card key={item.id} className="flex flex-col gap-3 p-4">
                <div className="flex items-start gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-brand/25 bg-brand/10 text-brand-light">
                    {item.kind === "plugin" ? <Puzzle className="h-5 w-5" /> : <Palette className="h-5 w-5" />}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <p className="truncate font-medium text-ink">{item.name}</p>
                      <Badge>v{item.version}</Badge>
                    </div>
                    <p className="truncate text-[11px] text-muted">by {item.author} · {categoryLabel(item.category)}</p>
                  </div>
                  {item.source === "local-sample" ? <Badge tone="warning">Sample</Badge> : <Badge tone="success">Published</Badge>}
                </div>
                <p className="line-clamp-2 text-xs leading-relaxed text-muted">{item.description}</p>
                <div className="flex flex-wrap gap-1">
                  {item.permissions.length === 0 ? <span className="chip">No permissions</span> : item.permissions.map((permission) => <span key={permission} className="chip">{permissionLabel(permission)}</span>)}
                </div>
                <div className="mt-auto flex items-center justify-between border-t border-edge/60 pt-2.5">
                  <span className="text-[10px] text-muted/80">{item.kind === "plugin" ? "Plugin" : "Theme"} · {item.downloads.toLocaleString()} downloads</span>
                  <Button size="sm" variant="secondary" onClick={() => setSelected(item)}>View details</Button>
                </div>
              </Card>
            ))}
          </div>
        )
      ) : null}

      {/* Details */}
      <Modal
        open={selected !== null}
        onClose={() => setSelected(null)}
        title={selected?.name ?? "Marketplace item"}
        description={selected ? `${selected.kind === "plugin" ? "Plugin" : "Theme"} · v${selected.version} · ${selected.author}` : undefined}
        width="max-w-xl"
        footer={
          selected ? (
            <>
              <Button variant="ghost" onClick={() => { setReportTarget(selected); setSelected(null); }}>
                <Flag className="h-3.5 w-3.5" /> Report
              </Button>
              <Button
                disabled={selected.source === "local-sample" || !selected.downloadUrl}
                loading={installing === selected.id}
                onClick={() => void install(selected)}
              >
                <Download className="h-4 w-4" /> Install
              </Button>
            </>
          ) : null
        }
      >
        {selected ? (
          <div className="space-y-4 text-sm">
            <p className="leading-relaxed text-muted">{selected.description}</p>
            {selected.source === "local-sample" ? (
              <p className="rounded-xl border border-warning/25 bg-warning/5 p-3 text-xs leading-relaxed text-warning">
                This is sample content from the development catalog. It has no downloadable package and cannot be
                installed.
              </p>
            ) : null}
            <div className="rounded-xl border border-edge bg-surface/50 p-3">
              <KeyValue label="Identifier"><span className="font-mono text-xs">{selected.id}</span></KeyValue>
              <KeyValue label="Version">{selected.version}</KeyValue>
              <KeyValue label="Category">{categoryLabel(selected.category)}</KeyValue>
              <KeyValue label="Source">{selected.source === "local-sample" ? "Bundled development catalog" : "Configured marketplace"}</KeyValue>
              <KeyValue label="Downloads">{selected.downloads.toLocaleString()}</KeyValue>
            </div>
            <div>
              <p className="label mb-1.5">Requested permissions</p>
              {selected.permissions.length === 0 ? (
                <p className="flex items-center gap-1.5 text-xs text-muted"><ShieldCheck className="h-3.5 w-3.5 text-success" /> No permissions requested.</p>
              ) : (
                <ul className="space-y-1 text-xs text-muted">
                  {selected.permissions.map((permission) => (
                    <li key={permission} className="flex items-center gap-2"><ShieldCheck className="h-3.5 w-3.5 text-brand-light" /> {permissionLabel(permission)} <span className="font-mono text-[10px] text-muted/60">({permission})</span></li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        ) : null}
      </Modal>

      {/* Report */}
      <Modal
        open={reportTarget !== null}
        onClose={() => setReportTarget(null)}
        title="Report marketplace item"
        description="Reports are stored locally in your data folder for review."
        footer={
          <>
            <Button variant="ghost" onClick={() => setReportTarget(null)}>Cancel</Button>
            <Button variant="danger" loading={reporting} disabled={reportReason.trim().length < 3} onClick={() => void submitReport()}>
              <Flag className="h-4 w-4" /> Send report
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <p className="text-sm text-muted">Reporting <span className="font-medium text-ink">{reportTarget?.name}</span>. Why is this item problematic?</p>
          <Field label="Reason" hint="3 to 1000 characters. Never include personal or account information.">
            <Textarea rows={4} value={reportReason} onChange={(event) => setReportReason(event.target.value)} maxLength={1000} placeholder="Malicious code, broken theme, misleading permissions…" className="font-sans text-sm" />
          </Field>
        </div>
      </Modal>
    </div>
  );
}
