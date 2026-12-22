import { useCallback, useEffect } from "react";
import { api } from "../services/api";
import type { Settings } from "../types";
import { hexToRgbChannels } from "../lib/format";

/** Applies persisted appearance preferences to the running window. */
export function applyAppearance(settings: Settings) {
  const root = document.documentElement;
  root.style.setProperty("--cn-brand", settings.appearance.accent);
  const channels = hexToRgbChannels(settings.appearance.accent);
  if (channels) root.style.setProperty("--cn-brand-rgb", channels);
  root.dataset.density = settings.appearance.density;
  root.dataset.animations = settings.appearance.animations ? "on" : "off";
  root.dataset.transparency = settings.appearance.transparency ? "on" : "off";
}

/**
 * Loads appearance settings at startup and whenever the backend reports a
 * change (the api layer emits `cosa:settings-changed`).
 */
export function useAppearance() {
  const load = useCallback(async () => {
    try {
      applyAppearance(await api.getSettings());
    } catch {
      // Browser preview without the Tauri backend: keep the defaults.
    }
  }, []);

  useEffect(() => {
    void load();
    const handler = () => void load();
    window.addEventListener("cosa:settings-changed", handler);
    return () => window.removeEventListener("cosa:settings-changed", handler);
  }, [load]);
}
