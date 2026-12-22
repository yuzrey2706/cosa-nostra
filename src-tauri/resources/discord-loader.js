/*
 * COSA NOSTRA runtime loader
 * ------------------------------------------------------------------
 * This file is placed inside Discord's app.asar by the COSA NOSTRA
 * installer, only after explicit user consent and a verified backup.
 *
 * It applies the active CSS theme and runs enabled, integrity-checked
 * plugins inside Discord's renderer through Electron's documented
 * webContents APIs. It never reads tokens, credentials or private data.
 *
 * EXPERIMENTAL: not validated against a live Discord client in this build.
 */
(() => {
  "use strict";
  const fs = require("fs");
  const path = require("path");
  const DATA_DIR = __COSA_DATA_DIR__;
  const RUNTIME_FILE = path.join(DATA_DIR, "runtime.json");
  const applied = new WeakSet();

  function readRuntime() {
    try {
      const raw = fs.readFileSync(RUNTIME_FILE, "utf8");
      const parsed = JSON.parse(raw);
      if (!parsed || parsed.version !== 1) return { themeCss: "", plugins: [] };
      return {
        themeCss: typeof parsed.themeCss === "string" ? parsed.themeCss : "",
        plugins: Array.isArray(parsed.plugins) ? parsed.plugins : [],
      };
    } catch (err) {
      return { themeCss: "", plugins: [] };
    }
  }

  function prelude(pluginId, permissions) {
    const perms = JSON.stringify(Array.isArray(permissions) ? permissions : []);
    return `(function () {
      "use strict";
      const PERMISSIONS = new Set(${perms});
      const requirePermission = (name) => {
        if (!PERMISSIONS.has(name)) throw new Error("COSA NOSTRA: permission " + name + " is required");
      };
      const cosa = {
        id: ${JSON.stringify(pluginId)},
        has: (name) => PERMISSIONS.has(name),
        injectCSS: (css) => {
          requirePermission("ui.css");
          const style = document.createElement("style");
          style.dataset.cosaPlugin = cosa.id;
          style.textContent = String(css);
          document.head.appendChild(style);
        },
        onElement: (selector, callback) => {
          requirePermission("ui.dom");
          const observer = new MutationObserver(() => {
            const el = document.querySelector(selector);
            if (el) callback(el);
          });
          observer.observe(document.documentElement, { childList: true, subtree: true });
          const existing = document.querySelector(selector);
          if (existing) callback(existing);
        },
        notify: (message) => {
          requirePermission("notifications");
          if (window.DiscordNative && DiscordNative.notification) {
            new Notification("COSA NOSTRA", { body: String(message) });
          }
        },
      };
      try {
`;
  }

  function epilogue() {
    return `
      } catch (err) {
        console.warn("[COSA NOSTRA] plugin failed:", err);
      }
    })();`;
  }

  /** Injects the active CSS as a toggleable style element instead of
   * insertCSS, so the in-client panel can enable/disable it for the session. */
  function applyTheme(webContents, css) {
    const literal = JSON.stringify(css);
    webContents.executeJavaScript(
      `(() => {
        if (!document.head) return;
        const previous = document.getElementById("cosa-theme");
        if (previous) previous.remove();
        const style = document.createElement("style");
        style.id = "cosa-theme";
        style.textContent = ${literal};
        document.head.appendChild(style);
      })()`,
      true
    ).catch(() => {});
  }

  /** The in-Discord COSA NOSTRA panel. Self-contained: this function is
   * serialised and executed in Discord's renderer, so it cannot close over
   * anything from the loader. */
  function cosaOverlay(payload) {
    "use strict";
    if (!/(^|\.)discord\.com$/.test(location.hostname)) return;
    if (window.__cosaOverlayMounted) return;
    window.__cosaOverlayMounted = true;

    const esc = (value) =>
      String(value).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
    const plugins = Array.isArray(payload.plugins) ? payload.plugins : [];

    const host = document.createElement("div");
    host.id = "cosa-nostra-overlay";
    host.style.cssText = "position:fixed;right:16px;bottom:16px;z-index:2147483000;";
    document.documentElement.appendChild(host);
    const shadow = host.attachShadow({ mode: "open" });

    const rows = plugins
      .map(
        (plugin) => `<div class="row"><span class="dot"></span><span class="name">${esc(plugin.name || plugin.id)}</span><span class="perm">${(plugin.permissions || []).length} perm.</span></div>`
      )
      .join("");

    shadow.innerHTML = `
      <style>
        :host { all: initial; }
        * { box-sizing: border-box; font-family: "Segoe UI", system-ui, sans-serif; }
        .fab { width: 40px; height: 40px; border-radius: 14px; border: 1px solid rgba(185,154,255,.5); background: radial-gradient(circle at 30% 20%, #8b5cf6, #2a1745 70%); color: #f7f3ff; font-weight: 700; font-size: 13px; letter-spacing: .04em; cursor: pointer; box-shadow: 0 8px 24px -8px rgba(139,92,246,.8); opacity: .85; transition: opacity .15s, transform .15s; }
        .fab:hover { opacity: 1; transform: translateY(-1px); }
        .panel { position: absolute; right: 0; bottom: 50px; width: 320px; max-height: min(60vh, 460px); display: flex; flex-direction: column; border-radius: 16px; border: 1px solid #30243f; background: rgba(16,13,24,.96); color: #f7f3ff; box-shadow: 0 24px 60px -18px #000; backdrop-filter: blur(18px); overflow: hidden; }
        .panel[hidden] { display: none; }
        header { padding: 12px 14px; border-bottom: 1px solid #30243f; display: flex; align-items: center; justify-content: space-between; }
        .brand { font-size: 11px; font-weight: 700; letter-spacing: .18em; color: #d8c6ff; }
        .badge { font-size: 9px; border: 1px solid rgba(139,92,246,.4); color: #b99aff; border-radius: 999px; padding: 2px 7px; }
        .body { padding: 12px 14px; overflow-y: auto; display: flex; flex-direction: column; gap: 12px; }
        h3 { margin: 0 0 6px; font-size: 10px; letter-spacing: .12em; text-transform: uppercase; color: #a69ab8; font-weight: 600; }
        .row { display: flex; align-items: center; gap: 8px; padding: 4px 0; font-size: 12px; }
        .dot { width: 6px; height: 6px; border-radius: 50%; background: #4ade80; flex: none; }
        .name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .perm { font-size: 10px; color: #a69ab8; }
        .toggle { display: flex; align-items: center; gap: 8px; font-size: 12px; cursor: pointer; }
        .toggle input { accent-color: #8b5cf6; width: 14px; height: 14px; }
        .note { margin: 0; font-size: 10px; line-height: 1.5; color: #a69ab8; border-left: 2px solid #30243f; padding-left: 8px; }
        .actions { display: flex; gap: 8px; }
        button.action { flex: 1; border-radius: 9px; border: 1px solid #30243f; background: #20182e; color: #f7f3ff; font-size: 11px; padding: 7px 8px; cursor: pointer; }
        button.action:hover { border-color: #8b5cf6; }
        button.primary { background: #8b5cf6; border-color: #8b5cf6; color: #fff; }
        .empty { font-size: 11px; color: #a69ab8; margin: 0; }
      </style>
      <button class="fab" type="button" aria-label="Open COSA NOSTRA panel">CN</button>
      <section class="panel" hidden>
        <header><span class="brand">COSA NOSTRA</span><span class="badge">EXPERIMENTAL</span></header>
        <div class="body">
          <div>
            <h3>Active theme</h3>
            <label class="toggle"><input type="checkbox" class="theme-toggle" checked /> ${esc(payload.themeId || "default")}</label>
          </div>
          <div>
            <h3>Enabled plugins (${plugins.length})</h3>
            ${rows || '<p class="empty">No plugin enabled.</p>'}
          </div>
          <p class="note">Session panel only. Persistent changes are made in the COSA NOSTRA desktop application.</p>
          <div class="actions">
            <button class="action" type="button" data-action="reload">Reload interface</button>
            <button class="action primary" type="button" data-action="close">Close</button>
          </div>
        </div>
      </section>`;

    const panel = shadow.querySelector(".panel");
    const toggle = shadow.querySelector(".theme-toggle");
    shadow.querySelector(".fab").addEventListener("click", () => { panel.hidden = !panel.hidden; });
    toggle.addEventListener("change", () => {
      const style = document.getElementById("cosa-theme");
      if (style) style.disabled = !toggle.checked;
    });
    shadow.querySelector('[data-action="reload"]').addEventListener("click", () => location.reload());
    shadow.querySelector('[data-action="close"]').addEventListener("click", () => { panel.hidden = true; });
    document.addEventListener("keydown", (event) => { if (event.key === "Escape") panel.hidden = true; });
  }

  function injectOverlay(webContents, runtime) {
    const payload = {
      themeId: runtime.themeId || "",
      plugins: (runtime.plugins || []).map((plugin) => ({
        id: plugin.id,
        name: plugin.name || plugin.id,
        permissions: plugin.permissions || [],
      })),
    };
    const script = `(${cosaOverlay.toString()})(${JSON.stringify(payload)});`;
    webContents.executeJavaScript(script, true).catch(() => {});
  }

  function apply(webContents) {
    if (!webContents || applied.has(webContents) || webContents.isDestroyed()) return;
    applied.add(webContents);
    const run = () => {
      if (webContents.isDestroyed()) return;
      const url = webContents.getURL();
      // Only Discord's own web app, never devtools, splashes or crash pages.
      if (!url.startsWith("https://discord.com/")) return;
      const runtime = readRuntime();
      if (runtime.themeCss) applyTheme(webContents, runtime.themeCss);
      for (const plugin of runtime.plugins) {
        if (!plugin || typeof plugin.code !== "string" || typeof plugin.id !== "string") continue;
        const script = prelude(plugin.id, plugin.permissions) + plugin.code + epilogue();
        webContents.executeJavaScript(script, true).catch(() => {});
      }
      injectOverlay(webContents, runtime);
    };
    if (webContents.isLoading()) {
      webContents.once("dom-ready", run);
    } else {
      run();
    }
  }

  const electron = require("electron");
  if (electron && electron.app) {
    electron.app.on("browser-window-created", (_event, window) => {
      try {
        apply(window.webContents);
      } catch (err) {
        console.warn("[COSA NOSTRA] failed to attach to window:", err);
      }
    });
    if (electron.webContents && typeof electron.webContents.getAllWebContents === "function") {
      electron.app.whenReady().then(() => {
        for (const wc of electron.webContents.getAllWebContents()) {
          try {
            apply(wc);
          } catch (err) {
            console.warn("[COSA NOSTRA] failed to attach:", err);
          }
        }
      }).catch(() => {});
    }
  } else {
    console.warn("[COSA NOSTRA] Electron runtime not found; loader inactive.");
  }
})();
