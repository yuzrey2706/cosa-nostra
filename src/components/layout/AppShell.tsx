import { AnimatePresence, motion } from "framer-motion";
import { AlertTriangle } from "lucide-react";
import { Outlet, useLocation } from "react-router-dom";
import { isTauri } from "../../services/api";
import { useAppearance } from "../../hooks/useAppearance";
import { Sidebar } from "./Sidebar";

export function AppShell() {
  const location = useLocation();
  useAppearance();
  return (
    <div className="flex h-screen overflow-hidden">
      <Sidebar />
      <main className="min-w-0 flex-1 overflow-y-auto">
        {!isTauri ? (
          <div className="flex items-start gap-2 border-b border-warning/30 bg-warning/10 px-6 py-2.5 text-xs text-warning">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            Backend unavailable: this browser preview cannot access the Rust services. Run{" "}
            <code className="rounded bg-black/30 px-1 font-mono">npm run tauri dev</code> for the real application.
          </div>
        ) : null}
        <div className="mx-auto w-full max-w-[1240px] px-6 py-6 lg:px-8">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={location.pathname}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.16, ease: "easeOut" }}
            >
              <Outlet />
            </motion.div>
          </AnimatePresence>
        </div>
      </main>
    </div>
  );
}
