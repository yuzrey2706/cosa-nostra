/*
 * COSA NOSTRA custom splash screen.
 *
 * This runs in Discord's Electron main process. Discord creates its splash as a
 * normal BrowserWindow whose preload is `splashScreenPreload.js`; we detect that
 * window and inject CSS/JS into its renderer once the DOM is ready. Nothing in
 * Discord's own archive is modified, so a Discord update cannot leave a broken
 * splash behind: if the detection fails, the native splash simply stays.
 *
 * Configuration: %APPDATA%\Vencord\cosa-splash.json (created with defaults).
 * Set "enabled": false (or delete the file and set it) to restore Discord's splash.
 */

import { app, BrowserWindowConstructorOptions, WebContents } from "electron";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "fs";
import { extname, join } from "path";
import { COSA_LOGO } from "./cosaLogo";

const DATA_DIR = process.env.DATA_DIR ?? join(app.getPath("userData"), "..", "Vencord");
const CONFIG_PATH = join(DATA_DIR, "cosa-splash.json");
const MAX_LOGO_BYTES = 5 * 1024 * 1024;

interface SplashConfig {
    enabled: boolean;
    logo: string;
    title: string;
    messages: string[];
    accent: string;
    background: string;
    duration: number;
    showProgress: boolean;
}

const DEFAULTS: SplashConfig = {
    enabled: true,
    // Empty means the embedded COSA NOSTRA logo (works offline).
    logo: "",
    title: "COSA NOSTRA",
    messages: [
        "Chargement de COSA NOSTRA...",
        "Préparation des plugins...",
        "Connexion à Discord..."
    ],
    accent: "#8b5cf6",
    background: "#08070d",
    duration: 1600,
    showProgress: true
};

const HEX = /^#[0-9a-f]{6}([0-9a-f]{2})?$/i;

function sanitise(raw: unknown): SplashConfig {
    const value = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
    const messages = Array.isArray(value.messages)
        ? value.messages.filter((m): m is string => typeof m === "string" && m.trim().length > 0).slice(0, 12).map(m => m.slice(0, 160))
        : [];
    return {
        enabled: typeof value.enabled === "boolean" ? value.enabled : DEFAULTS.enabled,
        logo: typeof value.logo === "string" ? value.logo.slice(0, 4096) : DEFAULTS.logo,
        title: typeof value.title === "string" && value.title.trim() ? value.title.slice(0, 60) : DEFAULTS.title,
        messages: messages.length ? messages : DEFAULTS.messages,
        accent: typeof value.accent === "string" && HEX.test(value.accent) ? value.accent : DEFAULTS.accent,
        background: typeof value.background === "string" && HEX.test(value.background) ? value.background : DEFAULTS.background,
        duration: typeof value.duration === "number" && Number.isFinite(value.duration)
            ? Math.min(10000, Math.max(300, Math.round(value.duration)))
            : DEFAULTS.duration,
        showProgress: typeof value.showProgress === "boolean" ? value.showProgress : DEFAULTS.showProgress
    };
}

function readConfig(): SplashConfig {
    try {
        if (!existsSync(CONFIG_PATH)) {
            mkdirSync(DATA_DIR, { recursive: true });
            writeFileSync(CONFIG_PATH, JSON.stringify(DEFAULTS, null, 4), "utf8");
            return DEFAULTS;
        }
        return sanitise(JSON.parse(readFileSync(CONFIG_PATH, "utf8")));
    } catch {
        return DEFAULTS;
    }
}

function resolveLogo(logo: string): string | null {
    if (!logo) return COSA_LOGO;
    if (/^(https?:|data:)/i.test(logo)) return logo;
    try {
        const bytes = readFileSync(logo);
        if (bytes.length > MAX_LOGO_BYTES) return null;
        const ext = extname(logo).toLowerCase();
        const mime = ext === ".gif" ? "image/gif"
            : ext === ".svg" ? "image/svg+xml"
                : ext === ".jpg" || ext === ".jpeg" ? "image/jpeg"
                    : ext === ".webp" ? "image/webp"
                        : "image/png";
        return `data:${mime};base64,${bytes.toString("base64")}`;
    } catch {
        return null;
    }
}

export function isSplashWindow(options: BrowserWindowConstructorOptions | undefined): boolean {
    const preload = String(options?.webPreferences?.preload ?? "");
    return /splash/i.test(preload);
}

function buildScript(config: SplashConfig, logo: string | null): string {
    const data = JSON.stringify({
        title: config.title,
        messages: config.messages,
        accent: config.accent,
        background: config.background,
        duration: config.duration,
        showProgress: config.showProgress,
        logo
    });
    return `(() => {
    "use strict";
    try {
        const cfg = ${data};
        if (document.getElementById("cosa-splash")) return;
        const style = document.createElement("style");
        style.textContent = \`
            #cosa-splash { position: fixed; inset: 0; z-index: 2147483647; display: flex; align-items: center; justify-content: center;
                background: radial-gradient(900px 500px at 50% 20%, \${cfg.accent}22, transparent 65%), \${cfg.background};
                color: #f7f3ff; font-family: "Segoe UI", system-ui, sans-serif; overflow: hidden; }
            #cosa-splash .wrap { display: flex; flex-direction: column; align-items: center; gap: 18px; text-align: center; padding: 24px; }
            #cosa-splash .logo-wrap { position: relative; width: 132px; height: 132px; display: flex; align-items: center; justify-content: center; }
            #cosa-splash .logo { width: 112px; height: 112px; object-fit: contain; border-radius: 26px;
                box-shadow: 0 0 60px -8px \${cfg.accent}aa; opacity: 0; animation: cosa-in \${cfg.duration}ms cubic-bezier(.2,.7,.3,1) forwards; }
            #cosa-splash .pulse { position: absolute; inset: 0; border-radius: 50%; border: 1px solid \${cfg.accent}55;
                animation: cosa-pulse \${Math.max(900, cfg.duration)}ms ease-out infinite; }
            #cosa-splash h1 { margin: 0; font-size: 18px; letter-spacing: .22em; font-weight: 600; color: #f7f3ff; }
            #cosa-splash .msg { height: 18px; font-size: 12px; color: #a69ab8; letter-spacing: .02em; transition: opacity .35s ease; }
            #cosa-splash .ring { width: 46px; height: 46px; margin-top: 4px; transform: rotate(-90deg); }
            #cosa-splash .ring circle { fill: none; stroke-width: 3; }
            #cosa-splash .ring .track { stroke: \${cfg.accent}22; }
            #cosa-splash .ring .bar { stroke: \${cfg.accent}; stroke-linecap: round; stroke-dasharray: 90 200; animation: cosa-spin 1.2s linear infinite; }
            #cosa-splash .bar-line { width: 220px; height: 3px; border-radius: 999px; background: \${cfg.accent}22; overflow: hidden; }
            #cosa-splash .bar-line span { display: block; height: 100%; width: 40%; border-radius: inherit; background: linear-gradient(90deg, transparent, \${cfg.accent}, transparent); animation: cosa-slide 1.4s ease-in-out infinite; }
            @keyframes cosa-in { 0% { opacity: 0; transform: scale(.86); } 60% { opacity: 1; transform: scale(1.04); } 100% { opacity: 1; transform: scale(1); } }
            @keyframes cosa-pulse { 0% { transform: scale(.9); opacity: .7; } 70% { transform: scale(1.35); opacity: 0; } 100% { opacity: 0; } }
            @keyframes cosa-spin { to { stroke-dashoffset: -290; } }
            @keyframes cosa-slide { 0% { transform: translateX(-120%); } 100% { transform: translateX(320%); } }
        \`;
        const host = document.createElement("div");
        host.id = "cosa-splash";
        host.innerHTML = \`
            <div class="wrap">
                <div class="logo-wrap">
                    <div class="pulse"></div>
                    \${cfg.logo ? '<img class="logo" alt="" src="' + cfg.logo.replace(/"/g, "&quot;") + '" onerror="this.style.display=\\'none\\'" />' : ""}
                </div>
                <h1></h1>
                <div class="msg"></div>
                \${cfg.showProgress ? '<svg class="ring" viewBox="0 0 46 46"><circle class="track" cx="23" cy="23" r="19"></circle><circle class="bar" cx="23" cy="23" r="19"></circle></svg>' : ""}
                <div class="bar-line"><span></span></div>
            </div>\`;
        host.querySelector("h1").textContent = cfg.title;
        const msg = host.querySelector(".msg");
        let index = 0;
        const show = () => {
            msg.style.opacity = "0";
            setTimeout(() => {
                msg.textContent = cfg.messages[index % cfg.messages.length];
                msg.style.opacity = "1";
                index += 1;
            }, 180);
        };
        show();
        const timer = setInterval(show, Math.max(1600, cfg.duration + 600));
        window.addEventListener("beforeunload", () => clearInterval(timer));
        document.body.appendChild(style);
        document.body.appendChild(host);
    } catch (err) {
        console.warn("[COSA NOSTRA] splash customization failed", err);
    }
})();`;
}

export function injectCustomSplash(webContents: WebContents) {
    const config = readConfig();
    if (!config.enabled) return;
    const logo = resolveLogo(config.logo);
    webContents.on("dom-ready", () => {
        webContents.executeJavaScript(buildScript(config, logo), true).catch(() => { });
    });
}
