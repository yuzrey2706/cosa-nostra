import { useState } from "react";
import { open, save } from "@tauri-apps/plugin-dialog";
import { Archive, Download, FileArchive, Plus, RotateCcw, Trash2, Upload } from "lucide-react";
import { api } from "../services/api";
import type { BackupInfo } from "../types";
import { formatBytes, formatDate } from "../lib/format";
import { useAsync } from "../hooks/useAsync";
import { useToast } from "../components/Toast";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Input,
  LoadingBlock,
  Modal,
  PageHeader,
} from "../components/ui";

export function BackupsPage() {
  const toast = useToast();
  const backups = useAsync(api.listBackups, []);
  const [name, setName] = useState("");
  const [creating, setCreating] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [restoreTarget, setRestoreTarget] = useState<BackupInfo | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<BackupInfo | null>(null);
  const [importing, setImporting] = useState(false);

  async function createBackup() {
    const trimmed = name.trim();
    if (!trimmed) {
      toast.push("Name your backup first.", "error");
      return;
    }
    setCreating(true);
    try {
      const created = await api.createBackup(trimmed);
      toast.push(`Backup "${created.name}" created (${formatBytes(created.size)}).`, "success");
      setName("");
      await backups.reload();
    } catch (error) {
      toast.push(error instanceof Error ? error.message : String(error), "error");
    } finally {
      setCreating(false);
    }
  }

  async function restore() {
    if (!restoreTarget) return;
    setBusyId(restoreTarget.id);
    try {
      await api.restoreBackup(restoreTarget.id);
      toast.push("Backup restored. Your settings, plugins and themes were replaced.", "success");
      setRestoreTarget(null);
      await backups.reload();
    } catch (error) {
      toast.push(error instanceof Error ? error.message : String(error), "error");
    } finally {
      setBusyId(null);
    }
  }

  async function remove() {
    if (!deleteTarget) return;
    setBusyId(deleteTarget.id);
    try {
      await api.deleteBackup(deleteTarget.id);
      toast.push("Backup deleted.", "success");
      setDeleteTarget(null);
      await backups.reload();
    } catch (error) {
      toast.push(error instanceof Error ? error.message : String(error), "error");
    } finally {
      setBusyId(null);
    }
  }

  async function exportBackup(backup: BackupInfo) {
    try {
      const destination = await save({
        title: "Export backup",
        defaultPath: `${backup.name.replace(/[^\w.-]+/g, "-")}.cnbackup`,
        filters: [{ name: "COSA NOSTRA backup", extensions: ["cnbackup"] }],
      });
      if (typeof destination !== "string") return;
      setBusyId(backup.id);
      await api.exportBackup(backup.id, destination);
      toast.push("Backup exported.", "success");
    } catch (error) {
      toast.push(error instanceof Error ? error.message : String(error), "error");
    } finally {
      setBusyId(null);
    }
  }

  async function importBackup() {
    try {
      const source = await open({ multiple: false, filters: [{ name: "COSA NOSTRA backup", extensions: ["cnbackup"] }] });
      if (typeof source !== "string") return;
      setImporting(true);
      const imported = await api.importBackup(source);
      toast.push(`Imported "${imported.name}".`, "success");
      await backups.reload();
    } catch (error) {
      toast.push(error instanceof Error ? error.message : String(error), "error");
    } finally {
      setImporting(false);
    }
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Backups"
        subtitle="Checkpoints of your COSA NOSTRA settings, plugins and themes. Discord credentials are never included."
        actions={
          <Button variant="secondary" onClick={() => void importBackup()} loading={importing}>
            <Upload className="h-4 w-4" /> Import
          </Button>
        }
      />

      <Card className="flex flex-wrap items-center gap-2 p-3">
        <Input value={name} onChange={(event) => setName(event.target.value)} placeholder="Backup name (e.g. Before plugin update)" maxLength={80} className="min-w-[240px] flex-1" onKeyDown={(event) => { if (event.key === "Enter") void createBackup(); }} />
        <Button onClick={() => void createBackup()} loading={creating}>
          <Plus className="h-4 w-4" /> Create backup
        </Button>
      </Card>

      {backups.loading && !backups.data ? <LoadingBlock label="Reading backups…" /> : null}
      {backups.error ? <ErrorState message={backups.error} onRetry={() => void backups.reload()} /> : null}

      {backups.data ? (
        backups.data.length === 0 ? (
          <EmptyState icon={<Archive className="h-5 w-5" />} title="No backup yet" description="Create your first checkpoint before installing plugins or themes. You can restore it at any time." />
        ) : (
          <div className="space-y-2">
            {backups.data.map((backup) => (
              <Card key={backup.id} className="flex flex-wrap items-center gap-4 p-4">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-brand/25 bg-brand/10 text-brand-light">
                  <FileArchive className="h-5 w-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <p className="truncate font-medium text-ink">{backup.name}</p>
                    <Badge>{formatBytes(backup.size)}</Badge>
                    <Badge tone="brand">app {backup.appVersion}</Badge>
                  </div>
                  <p className="text-[11px] text-muted">
                    {formatDate(backup.createdAt)} · {backup.includes.join(", ") || "No content"}
                  </p>
                </div>
                <div className="flex items-center gap-1">
                  <Button size="sm" variant="secondary" onClick={() => setRestoreTarget(backup)}>
                    <RotateCcw className="h-3.5 w-3.5" /> Restore
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => void exportBackup(backup)} loading={busyId === backup.id} aria-label="Export backup">
                    <Download className="h-3.5 w-3.5" />
                  </Button>
                  <Button size="sm" variant="ghost" className="text-danger hover:text-danger" onClick={() => setDeleteTarget(backup)} aria-label="Delete backup">
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </Card>
            ))}
          </div>
        )
      ) : null}

      <Modal
        open={restoreTarget !== null}
        onClose={() => setRestoreTarget(null)}
        title="Restore backup"
        description="Your current configuration is moved aside during the restore and can be recovered if anything fails."
        footer={
          <>
            <Button variant="ghost" onClick={() => setRestoreTarget(null)}>Cancel</Button>
            <Button loading={busyId === restoreTarget?.id} onClick={() => void restore()}>
              <RotateCcw className="h-4 w-4" /> Restore
            </Button>
          </>
        }
      >
        <p className="text-sm leading-relaxed text-muted">
          Restore <span className="font-medium text-ink">{restoreTarget?.name}</span> from{" "}
          {formatDate(restoreTarget?.createdAt)}? Current settings, plugins and themes will be replaced. The Discord
          installation itself is not modified.
        </p>
      </Modal>

      <Modal
        open={deleteTarget !== null}
        onClose={() => setDeleteTarget(null)}
        title="Delete backup"
        description="The archive file is permanently removed."
        footer={
          <>
            <Button variant="ghost" onClick={() => setDeleteTarget(null)}>Cancel</Button>
            <Button variant="danger" loading={busyId === deleteTarget?.id} onClick={() => void remove()}>
              <Trash2 className="h-4 w-4" /> Delete
            </Button>
          </>
        }
      >
        <p className="text-sm text-muted">
          Delete <span className="font-medium text-ink">{deleteTarget?.name}</span>? This cannot be undone.
        </p>
      </Modal>
    </div>
  );
}
