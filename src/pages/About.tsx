import { Cpu, FolderOpen, Info, Lock, Palette, ShieldCheck, TriangleAlert } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { api } from "../services/api";
import { useAsync } from "../hooks/useAsync";
import { Badge, Button, Card, KeyValue, PageHeader } from "../components/ui";

const LIMITATIONS = [
  {
    title: "Discord injection is experimental",
    body: "The ASAR patcher, backup, verification and rollback are implemented and unit-tested on synthetic archives, but this build has not been validated against a live Discord client. Discord updates regularly and may break the loader. Use Repair or Uninstall if that happens.",
  },
  {
    title: "Discord Terms",
    body: "Modifying the Discord client may violate Discord's Terms of Service. COSA NOSTRA is a local customization tool: you decide whether to install the core, and you can restore the original archive at any time.",
  },
  {
    title: "Marketplace needs a real endpoint",
    body: "The bundled catalog is explicitly-labeled sample content and cannot be installed. A real https marketplace URL must be configured in Settings.",
  },
  {
    title: "Updates are never silent",
    body: "COSA NOSTRA verifies the SHA-256 of a downloaded installer before reporting it. Publisher signature verification is not implemented in this build, and no update is ever executed or installed automatically.",
  },
];

export function AboutPage() {
  const navigate = useNavigate();
  const appInfo = useAsync(api.appInfo, []);

  return (
    <div className="space-y-5">
      <PageHeader title="About" subtitle="COSA NOSTRA — a premium Discord customization ecosystem with transparent, local-first engineering." />

      <div className="relative overflow-hidden rounded-2xl border border-edge bg-panel">
        <img src="/brand/banner.png" alt="" className="absolute inset-0 h-full w-full object-cover opacity-40" aria-hidden />
        <div className="absolute inset-0 bg-gradient-to-r from-bg via-bg/85 to-bg/30" aria-hidden />
        <div className="relative flex flex-col gap-4 px-6 py-7 md:flex-row md:items-center">
          <img src="/brand/logo.png" alt="COSA NOSTRA logo" className="h-20 w-20 rounded-2xl border border-brand/40 object-cover shadow-glow" />
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-2xl font-bold tracking-[0.08em] text-ink">COSA NOSTRA</h2>
              <Badge tone="brand">v{appInfo.data?.version ?? "0.1.0"}</Badge>
              <Badge>Windows desktop</Badge>
            </div>
            <p className="max-w-2xl text-sm leading-relaxed text-muted">
              Plugins, themes, backups, diagnostics and updates for your Discord experience, wrapped in a
              black-and-violet desktop application. Local-first, no telemetry, no account access.
            </p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card className="space-y-3">
          <div className="flex items-center gap-2 text-brand-light"><Cpu className="h-4 w-4" /><h3 className="font-medium text-ink">Architecture</h3></div>
          <ul className="space-y-1.5 text-xs leading-relaxed text-muted">
            <li>• Tauri 2 desktop shell (Windows WebView2)</li>
            <li>• Rust backend: ASAR engine, installer, plugins, themes, backups, diagnostics, updates</li>
            <li>• React + TypeScript + Vite frontend</li>
            <li>• JSON configuration stored atomically in the application data folder</li>
            <li>• Strictly typed command bridge between UI and services</li>
          </ul>
        </Card>
        <Card className="space-y-3">
          <div className="flex items-center gap-2 text-brand-light"><ShieldCheck className="h-4 w-4" /><h3 className="font-medium text-ink">Security & privacy</h3></div>
          <ul className="space-y-1.5 text-xs leading-relaxed text-muted">
            <li>• No access to Discord tokens, credentials or messages</li>
            <li>• Manifest permission allow-list for plugins</li>
            <li>• SHA-256 integrity for plugins and downloads</li>
            <li>• Verified backup before any Discord file is modified</li>
            <li>• Path traversal and zip-slip protections</li>
            <li>• Sandboxed theme preview (no scripts, no network)</li>
          </ul>
        </Card>
        <Card className="space-y-3">
          <div className="flex items-center gap-2 text-brand-light"><Palette className="h-4 w-4" /><h3 className="font-medium text-ink">Brand</h3></div>
          <p className="text-xs leading-relaxed text-muted">
            COSA NOSTRA's identity is obsidian black, deep violet and metallic lavender. The official logo and banner
            ship with the application and are never replaced by generated artwork.
          </p>
          <div className="flex flex-wrap gap-1.5">
            {["#08070D", "#171222", "#8B5CF6", "#D8C6FF", "#F7F3FF"].map((color) => (
              <span key={color} className="flex items-center gap-1.5 rounded-full border border-edge bg-surface/60 px-2 py-0.5 text-[10px] text-muted">
                <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: color }} /> {color}
              </span>
            ))}
          </div>
        </Card>
      </div>

      <Card className="space-y-3">
        <div className="flex items-center gap-2 text-brand-light"><TriangleAlert className="h-4 w-4" /><h3 className="font-medium text-ink">Honest limitations</h3></div>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {LIMITATIONS.map((item) => (
            <div key={item.title} className="rounded-xl border border-edge bg-surface/40 p-3">
              <p className="text-xs font-semibold text-ink">{item.title}</p>
              <p className="mt-1 text-[11px] leading-relaxed text-muted">{item.body}</p>
            </div>
          ))}
        </div>
      </Card>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card className="space-y-2">
          <div className="flex items-center gap-2 text-brand-light"><Lock className="h-4 w-4" /><h3 className="font-medium text-ink">Application data</h3></div>
          {appInfo.data ? (
            <>
              <KeyValue label="Identifier">{appInfo.data.identifier}</KeyValue>
              <KeyValue label="Data folder"><span className="font-mono text-[10px]">{appInfo.data.dataDir}</span></KeyValue>
              <KeyValue label="Log file"><span className="font-mono text-[10px]">{appInfo.data.logPath}</span></KeyValue>
              <Button size="sm" variant="secondary" onClick={() => void api.openDataFolder()}>
                <FolderOpen className="h-3.5 w-3.5" /> Open data folder
              </Button>
            </>
          ) : (
            <p className="text-xs text-muted">Application information unavailable.</p>
          )}
        </Card>
        <Card className="space-y-3">
          <div className="flex items-center gap-2 text-brand-light"><Info className="h-4 w-4" /><h3 className="font-medium text-ink">Credits</h3></div>
          <p className="text-xs leading-relaxed text-muted">
            Built with Tauri, Rust, React, TypeScript, Vite, Tailwind CSS, Framer Motion and Lucide.
            The Discord-side customization layer is a <span className="text-ink">GPL-3.0 fork of Vencord</span>
            (see <span className="font-mono text-[10px]">discord-fork/NOTICE.md</span>); the COSA NOSTRA desktop
            application is original work. COSA NOSTRA is distributed under GPL-3.0.
          </p>
          <p className="text-[11px] leading-relaxed text-muted/80">
            Discord is a trademark of Discord Inc. COSA NOSTRA is not affiliated with or endorsed by Discord Inc.
          </p>
          <div className="flex gap-2">
            <Button size="sm" variant="secondary" onClick={() => navigate("/diagnostics")}>Run diagnostics</Button>
            <Button size="sm" variant="ghost" onClick={() => navigate("/backups")}>Manage backups</Button>
          </div>
        </Card>
      </div>
    </div>
  );
}
