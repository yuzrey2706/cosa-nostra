import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Bug, FolderOpen, RefreshCw, ScrollText, Terminal, Trash2 } from "lucide-react";
import { api } from "../services/api";
import { formatBytes } from "../lib/format";
import { useAsync } from "../hooks/useAsync";
import { useToast } from "../components/Toast";
import { CompatibilityBadge } from "../components/CompatibilityBadge";
import {
  Badge,
  Button,
  Card,
  ErrorState,
  KeyValue,
  LoadingBlock,
  Modal,
  PageHeader,
} from "../components/ui";

export function DeveloperToolsPage() {
  const navigate = useNavigate();
  const toast = useToast();
  const appInfo = useAsync(api.appInfo, []);
  const profiles = useAsync(api.clientProfiles, []);
  const runtime = useAsync(api.readRuntime, []);
  const [logsOpen, setLogsOpen] = useState(false);
  const [logs, setLogs] = useState("");
  const [logsLoading, setLogsLoading] = useState(false);
  const [exporting, setExporting] = useState(false);

  async function openLogs() {
    setLogsOpen(true);
    setLogsLoading(true);
    try {
      setLogs(await api.readLogs(500));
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

  async function exportConfiguration() {
    setExporting(true);
    try {
      const backup = await api.createBackup(`Developer export ${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}`);
      toast.push(`Configuration exported: ${backup.path}`, "success");
    } catch (error) {
      toast.push(error instanceof Error ? error.message : String(error), "error");
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Developer Tools"
        subtitle="Transparent access to COSA NOSTRA's runtime, logs, client profiles and configuration."
        actions={
          <>
            <Button variant="secondary" onClick={() => void openLogs()}>
              <ScrollText className="h-4 w-4" /> Logs
            </Button>
            <Button variant="secondary" onClick={() => void api.openDataFolder()} disabled={!appInfo.data}>
              <FolderOpen className="h-4 w-4" /> Data folder
            </Button>
            <Button onClick={() => void exportConfiguration()} loading={exporting}>
              <Terminal className="h-4 w-4" /> Export config
            </Button>
          </>
        }
      />

      {appInfo.error ? <ErrorState message={appInfo.error} /> : null}

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Card className="space-y-1">
          <div className="mb-2 flex items-center gap-2">
            <Bug className="h-4 w-4 text-brand-light" />
            <h3 className="font-medium text-ink">Environment</h3>
          </div>
          {appInfo.data ? (
            <>
              <KeyValue label="Name">{appInfo.data.name}</KeyValue>
              <KeyValue label="Version">{appInfo.data.version}</KeyValue>
              <KeyValue label="Identifier">{appInfo.data.identifier}</KeyValue>
              <KeyValue label="Data directory"><span className="font-mono text-[10px]">{appInfo.data.dataDir}</span></KeyValue>
              <KeyValue label="Log file"><span className="font-mono text-[10px]">{appInfo.data.logPath}</span></KeyValue>
            </>
          ) : (
            <LoadingBlock label="Reading environment…" />
          )}
        </Card>

        <Card className="space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Bug className="h-4 w-4 text-brand-light" />
              <h3 className="font-medium text-ink">Client profiles</h3>
            </div>
            <Button size="sm" variant="ghost" onClick={() => void profiles.reload()} loading={profiles.loading}>
              <RefreshCw className="h-3.5 w-3.5" /> Refresh
            </Button>
          </div>
          {profiles.error ? <ErrorState message={profiles.error} onRetry={() => void profiles.reload()} /> : null}
          {profiles.data?.length === 0 ? <p className="text-xs text-muted">No Discord client detected.</p> : null}
          <div className="space-y-2">
            {(profiles.data ?? []).map((profile) => (
              <div key={profile.installation.id} className="rounded-xl border border-edge bg-surface/40 p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-xs font-medium text-ink">{profile.installation.branch} {profile.installation.version}</p>
                  <Badge tone="brand" className="uppercase">{profile.architecture}</Badge>
                  <CompatibilityBadge status={profile.overall} />
                </div>
                <p className="mt-1 break-all font-mono text-[10px] text-muted">{profile.installation.appPath}</p>
                <p className="mt-1 text-[11px] text-muted">{profile.capabilities.length} capabilities evaluated · {profile.evidence.length} architecture markers</p>
              </div>
            ))}
          </div>
        </Card>
      </div>

      <Card className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Terminal className="h-4 w-4 text-brand-light" />
            <h3 className="font-medium text-ink">Runtime snapshot</h3>
            <Badge>runtime.json</Badge>
          </div>
          <Button size="sm" variant="ghost" onClick={() => void runtime.reload()} loading={runtime.loading}>
            <RefreshCw className="h-3.5 w-3.5" /> Reload
          </Button>
        </div>
        {runtime.error ? <ErrorState message={runtime.error} onRetry={() => void runtime.reload()} /> : null}
        {runtime.loading && !runtime.data ? (
          <LoadingBlock label="Reading runtime…" />
        ) : (
          <pre className="max-h-[360px] overflow-auto rounded-xl border border-edge bg-bg/80 p-3 font-mono text-[11px] leading-relaxed text-muted">
            {runtime.data ?? "No runtime snapshot."}
          </pre>
        )}
        <p className="text-[11px] text-muted">
          The runtime contains the active theme CSS and enabled plugin sources passed to the Discord loader. It never contains credentials.
        </p>
      </Card>

      <Card className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-medium text-ink">Diagnostics</h3>
          <p className="text-xs text-muted">Run the full health check and export a technical report.</p>
        </div>
        <Button variant="secondary" onClick={() => navigate("/diagnostics")}>Open Diagnostics</Button>
      </Card>

      <Modal
        open={logsOpen}
        onClose={() => setLogsOpen(false)}
        title="Application logs"
        description={`Local log file${appInfo.data ? ` · ${formatBytes(logs.length)} displayed` : ""}`}
        width="max-w-3xl"
        footer={
          <>
            <Button variant="ghost" onClick={() => void clearLogs()}>
              <Trash2 className="h-4 w-4" /> Clear logs
            </Button>
            <Button variant="secondary" onClick={() => setLogsOpen(false)}>Close</Button>
          </>
        }
      >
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
