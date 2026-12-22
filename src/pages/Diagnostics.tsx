import { save } from "@tauri-apps/plugin-dialog";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Info,
  RefreshCw,
  Stethoscope,
  XCircle,
} from "lucide-react";
import { api } from "../services/api";
import { formatDate } from "../lib/format";
import { useAsync } from "../hooks/useAsync";
import { useToast } from "../components/Toast";
import {
  Badge,
  Button,
  Card,
  ErrorState,
  KeyValue,
  LoadingBlock,
  PageHeader,
  StatusPill,
} from "../components/ui";

const STATUS_ICON = {
  ok: CheckCircle2,
  warning: AlertTriangle,
  error: XCircle,
  info: Info,
} as const;

const STATUS_COLOR = {
  ok: "text-success",
  warning: "text-warning",
  error: "text-danger",
  info: "text-brand-light",
} as const;

export function DiagnosticsPage() {
  const toast = useToast();
  const report = useAsync(api.runDiagnostics, []);
  const data = report.data;

  async function exportReport() {
    if (!data) return;
    try {
      const destination = await save({
        title: "Export diagnostic report",
        defaultPath: `cosa-nostra-diagnostics-${new Date().toISOString().slice(0, 10)}.json`,
        filters: [{ name: "JSON report", extensions: ["json"] }],
      });
      if (typeof destination !== "string") return;
      await api.exportDiagnostics(destination);
      toast.push("Diagnostic report exported.", "success");
    } catch (error) {
      toast.push(error instanceof Error ? error.message : String(error), "error");
    }
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Diagnostics"
        subtitle="A real health check of the application, Discord detection, plugins, themes, permissions and updates."
        actions={
          <>
            <Button variant="secondary" onClick={() => void report.reload()} loading={report.loading}>
              <RefreshCw className="h-4 w-4" /> Run again
            </Button>
            <Button onClick={() => void exportReport()} disabled={!data}>
              <Download className="h-4 w-4" /> Export report
            </Button>
          </>
        }
      />

      {report.loading && !data ? <LoadingBlock label="Running diagnostics…" /> : null}
      {report.error ? <ErrorState message={report.error} onRetry={() => void report.reload()} /> : null}

      {data ? (
        <>
          <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
            {(["ok", "warning", "error", "info"] as const).map((status) => {
              const Icon = STATUS_ICON[status];
              return (
                <Card key={status} className="flex items-center gap-2.5 p-3">
                  <Icon className={`h-4 w-4 ${STATUS_COLOR[status]}`} />
                  <div>
                    <p className="text-lg font-semibold leading-none text-ink">{data.summary[status] ?? 0}</p>
                    <p className="text-[11px] capitalize text-muted">{status}</p>
                  </div>
                </Card>
              );
            })}
          </div>

          <Card className="space-y-1">
            <KeyValue label="Generated">{formatDate(data.generatedAt)}</KeyValue>
            <KeyValue label="Application">{data.appVersion}</KeyValue>
            <KeyValue label="Platform">{data.platform}</KeyValue>
          </Card>

          <div className="flex items-start gap-2 rounded-xl border border-edge bg-surface/50 px-3.5 py-2.5 text-[11px] leading-relaxed text-muted">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand-light" />
            The report contains only technical checks. It never includes messages, credentials, tokens or Discord
            account information.
          </div>

          <div className="space-y-2">
            {data.checks.map((check) => {
              const Icon = STATUS_ICON[check.status] ?? Info;
              return (
                <Card key={check.id} className="flex items-start gap-3 p-4">
                  <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${STATUS_COLOR[check.status] ?? "text-muted"}`} />
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-medium text-ink">{check.label}</p>
                      <StatusPill status={check.status} />
                      <Badge className="font-mono text-[10px]">{check.id}</Badge>
                    </div>
                    <p className="text-xs leading-relaxed text-muted">{check.detail}</p>
                    {check.recommendation ? (
                      <p className="text-xs leading-relaxed text-brand-light">→ {check.recommendation}</p>
                    ) : null}
                  </div>
                </Card>
              );
            })}
          </div>
        </>
      ) : null}

      {!report.loading && !data && !report.error ? (
        <Card className="flex items-center gap-3 text-sm text-muted">
          <Stethoscope className="h-4 w-4" /> Run diagnostics to inspect the application.
        </Card>
      ) : null}
    </div>
  );
}
