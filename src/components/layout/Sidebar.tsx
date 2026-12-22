import { motion } from "framer-motion";
import {
  Archive,
  Download,
  Home,
  Info,
  LayoutGrid,
  MessageSquare,
  Palette,
  PanelLeftClose,
  PanelLeftOpen,
  Puzzle,
  Settings,
  SlidersHorizontal,
  Stethoscope,
  Terminal,
  Wifi,
  WifiOff,
} from "lucide-react";
import { useState } from "react";
import { NavLink } from "react-router-dom";
import { api } from "../../services/api";
import { useAsync } from "../../hooks/useAsync";
import { cn } from "../ui";

const NAV_ITEMS = [
  { to: "/", label: "Home", icon: Home, end: true },
  { to: "/installation", label: "Installation", icon: Download },
  { to: "/plugins", label: "Plugins", icon: Puzzle },
  { to: "/marketplace", label: "Marketplace", icon: LayoutGrid },
  { to: "/themes", label: "Themes", icon: Palette },
  { to: "/customization", label: "Customization", icon: SlidersHorizontal },
  { to: "/discord-settings", label: "Discord Settings", icon: MessageSquare },
  { to: "/settings", label: "COSA NOSTRA Settings", icon: Settings },
  { to: "/backups", label: "Backups", icon: Archive },
  { to: "/diagnostics", label: "Diagnostics", icon: Stethoscope },
  { to: "/developer-tools", label: "Developer Tools", icon: Terminal },
  { to: "/about", label: "About", icon: Info },
];

export function Sidebar() {
  const dashboard = useAsync(api.dashboard, []);
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem("cosa.sidebar") === "collapsed";
    } catch {
      return false;
    }
  });
  const discordDetected = (dashboard.data?.installations.length ?? 0) > 0;
  const coreActive = dashboard.data?.coreStatuses.some((status) => status.patched) ?? false;

  function toggle() {
    const next = !collapsed;
    setCollapsed(next);
    try {
      localStorage.setItem("cosa.sidebar", next ? "collapsed" : "expanded");
    } catch {
      // localStorage unavailable: the preference simply is not persisted.
    }
  }

  return (
    <aside
      className={cn(
        "flex h-full shrink-0 flex-col border-r border-edge/70 bg-surface/60 transition-[width] duration-200",
        collapsed ? "w-[76px]" : "w-[248px]",
      )}
    >
      <div className={cn("flex items-center gap-3 pb-5 pt-6", collapsed ? "justify-center px-2" : "px-5")}>
        <img
          src="/brand/logo.png"
          alt="COSA NOSTRA logo"
          className="h-10 w-10 shrink-0 rounded-xl border border-brand/30 object-cover shadow-glow"
          draggable={false}
        />
        {!collapsed ? (
          <div className="min-w-0">
            <p className="font-display text-[13px] font-bold tracking-[0.16em] text-ink">COSA NOSTRA</p>
            <p className="truncate text-[10px] uppercase tracking-[0.16em] text-muted">Customization suite</p>
          </div>
        ) : null}
      </div>

      <nav className={cn("flex-1 space-y-1 overflow-y-auto pb-4", collapsed ? "px-2" : "px-3")}>
        {NAV_ITEMS.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            title={collapsed ? item.label : undefined}
            className={({ isActive }) =>
              cn(
                "group relative flex items-center gap-3 rounded-xl py-2.5 text-sm transition-colors",
                collapsed ? "justify-center px-0" : "px-3",
                isActive ? "text-ink" : "text-muted hover:bg-elevated/40 hover:text-ink",
              )
            }
          >
            {({ isActive }) => (
              <>
                {isActive ? (
                  <motion.span
                    layoutId="sidebar-active"
                    className="absolute inset-0 rounded-xl border border-brand/25 bg-brand/10"
                    transition={{ type: "spring", stiffness: 420, damping: 34 }}
                  />
                ) : null}
                <item.icon className={cn("relative h-4 w-4 shrink-0", isActive && "text-brand-light")} aria-hidden />
                {!collapsed ? <span className="relative truncate font-medium">{item.label}</span> : null}
              </>
            )}
          </NavLink>
        ))}
      </nav>

      <div className={cn("space-y-2 border-t border-edge/60 py-3", collapsed ? "px-2" : "px-4")}>
        <div
          className={cn(
            "flex items-center rounded-lg border border-edge/70 bg-panel/60 px-2.5 py-2 text-[11px]",
            collapsed ? "justify-center" : "justify-between",
          )}
          title={discordDetected ? "Discord detected" : "Discord not detected"}
        >
          {collapsed ? (
            discordDetected ? <Wifi className="h-3.5 w-3.5 text-success" /> : <WifiOff className="h-3.5 w-3.5 text-muted" />
          ) : (
            <>
              <span className="flex items-center gap-2 text-muted">
                {discordDetected ? <Wifi className="h-3.5 w-3.5 text-success" /> : <WifiOff className="h-3.5 w-3.5" />}
                Discord
              </span>
              <span className={cn("font-semibold", discordDetected ? "text-success" : "text-muted")}>
                {dashboard.loading ? "…" : discordDetected ? (coreActive ? "Connected" : "Detected") : "Not found"}
              </span>
            </>
          )}
        </div>
        {!collapsed ? (
          <div className="flex items-center justify-between px-1 text-muted">
            <span className="text-[11px]">COSA NOSTRA</span>
            <span className="font-mono text-[10px] text-muted/90">
              v{dashboard.data?.appVersion ?? "0.1.0"}
              {dashboard.data?.updateConfigured ? <span className="ml-1 inline-block h-1.5 w-1.5 rounded-full bg-brand-light align-middle" title="Update feed configured" /> : null}
            </span>
          </div>
        ) : null}
        <button
          onClick={toggle}
          className="flex w-full items-center justify-center gap-2 rounded-lg px-2 py-1.5 text-[11px] text-muted transition hover:bg-elevated/50 hover:text-ink"
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        >
          {collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <><PanelLeftClose className="h-4 w-4" /> Collapse</>}
        </button>
      </div>
    </aside>
  );
}
