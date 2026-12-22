/*
 * Cosafy - compact "held in the cords" music widget.
 *
 * Data comes from a source adapter (setCosafySource). No source is bundled:
 * the widget shows an honest empty state instead of fake music.
 */

import { Heading } from "@components/Heading";
import { Margins } from "@components/margins";
import { Paragraph } from "@components/Paragraph";
import { SettingsTab } from "@components/settings/tabs/BaseTab";
import { React, useEffect, useState } from "@webpack/common";

import "./CosafyTab.css";

interface PlaylistInfo {
    title: string;
    author: string;
    thumbnail: string | null;
}

/** Paints a data-URL image on a canvas (immune to Discord's image CSP). */
function CanvasCover({ dataUrl, size }: { dataUrl: string; size: number; }) {
    const ref = React.useRef<HTMLCanvasElement>(null);

    useEffect(() => {
        const canvas = ref.current;
        if (!canvas) return;
        try {
            const [meta, base64] = dataUrl.split(",");
            const mime = /data:([^;]+)/.exec(meta)?.[1] ?? "image/jpeg";
            const bytes = Uint8Array.from(atob(base64), c => c.charCodeAt(0));
            createImageBitmap(new Blob([bytes], { type: mime }))
                .then(bitmap => {
                    canvas.width = bitmap.width;
                    canvas.height = bitmap.height;
                    canvas.getContext("2d")?.drawImage(bitmap, 0, 0);
                    bitmap.close();
                })
                .catch(() => { });
        } catch {
            // Keep the empty canvas on malformed data.
        }
    }, [dataUrl]);

    return <canvas ref={ref} aria-hidden style={{ width: size, height: size, borderRadius: 10, objectFit: "cover" }} />;
}

function readLocal<T>(key: string, fallback: T): T {
    try {
        const raw = window.localStorage?.getItem(key);
        return raw ? JSON.parse(raw) as T : fallback;
    } catch {
        return fallback;
    }
}

function writeLocal(key: string, value: string) {
    try {
        window.localStorage?.setItem(key, value);
    } catch {
        // Storage unavailable in this renderer: the playlist still works for the session.
    }
}

function playlistId(url: string): string | null {
    return /playlist\/([a-zA-Z0-9]+)/.exec(url)?.[1] ?? null;
}

/* -------------------------------------------------------------------------
 * Persistent mini player.
 * Lives in document.body, outside React, so closing the settings tab does not
 * stop the music. Stop destroys the iframe (the only reliable way to stop a
 * cross-origin player); volume/next stay inside Spotify's official player.
 * ---------------------------------------------------------------------- */

interface MiniPlayer {
    host: HTMLDivElement | null;
    panel: HTMLDivElement | null;
    frame: HTMLIFrameElement | null;
    label: HTMLSpanElement | null;
    currentId: string | null;
}

const mini: MiniPlayer = { host: null, panel: null, frame: null, label: null, currentId: null };

function ensureMiniPlayer() {
    if (mini.host?.isConnected) return;
    const style = document.createElement("style");
    style.textContent = `
        #cosa-cosafy-mini { position: fixed; right: 16px; bottom: 64px; z-index: 2147482000;
            display: flex; flex-direction: column; align-items: flex-end; gap: 8px;
            font-family: "Segoe UI", system-ui, sans-serif; }
        #cosa-cosafy-mini .cn-bar { display: flex; align-items: center; gap: 8px; padding: 6px 8px 6px 12px;
            border-radius: 12px; border: 1px solid rgba(216,198,255,.25); background: rgba(16,13,24,.94);
            color: #d8c6ff; font-size: 11px; box-shadow: 0 12px 30px -12px #000; backdrop-filter: blur(12px); }
        #cosa-cosafy-mini .cn-title { max-width: 180px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        #cosa-cosafy-mini button { border: 1px solid rgba(216,198,255,.2); background: rgba(32,24,46,.9);
            color: #d8c6ff; border-radius: 8px; font-size: 11px; padding: 4px 9px; cursor: pointer; }
        #cosa-cosafy-mini button:hover { border-color: #a855f7; color: #fff; }
        #cosa-cosafy-mini .cn-panel { width: 340px; max-width: calc(100vw - 32px); padding: 8px;
            border-radius: 14px; border: 1px solid rgba(168,85,247,.35); background: rgba(16,13,24,.96);
            box-shadow: 0 24px 60px -18px #000; backdrop-filter: blur(14px); }
        #cosa-cosafy-mini .cn-panel[hidden] { display: none; }
    `;
    document.head.appendChild(style);

    const host = document.createElement("div");
    host.id = "cosa-cosafy-mini";
    const bar = document.createElement("div");
    bar.className = "cn-bar";
    const label = document.createElement("span");
    label.className = "cn-title";
    label.textContent = "Cosafy (beta)";
    const show = document.createElement("button");
    show.type = "button";
    show.textContent = "Player";
    const stop = document.createElement("button");
    stop.type = "button";
    stop.textContent = "Stop";
    bar.append(label, show, stop);
    const panel = document.createElement("div");
    panel.className = "cn-panel";
    panel.hidden = true;
    host.append(bar, panel);
    document.body.appendChild(host);

    show.addEventListener("click", () => { panel.hidden = !panel.hidden; });
    stop.addEventListener("click", () => stopMiniPlayer());

    mini.host = host;
    mini.panel = panel;
    mini.label = label;
}

function playPlaylist(id: string, title: string) {
    ensureMiniPlayer();
    if (mini.currentId !== id && mini.panel) {
        mini.frame?.remove();
        const frame = document.createElement("iframe");
        frame.src = `https://open.spotify.com/embed/playlist/${id}?utm_source=cosanostra&theme=0`;
        frame.width = "100%";
        frame.height = "152";
        frame.setAttribute("allow", "autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture");
        frame.style.cssText = "border:none;border-radius:12px;display:block;";
        mini.panel.appendChild(frame);
        mini.frame = frame;
        mini.currentId = id;
    }
    if (mini.panel) mini.panel.hidden = false;
    if (mini.label) mini.label.textContent = `♪ ${title}`;
}

function stopMiniPlayer() {
    mini.frame?.remove();
    mini.frame = null;
    mini.currentId = null;
    if (mini.panel) mini.panel.hidden = true;
    if (mini.label) mini.label.textContent = "Cosafy (beta)";
}

export interface CosafyTrack {
    title: string;
    artist: string;
    artUrl?: string;
    durationMs: number;
    progressMs: number;
    isPlaying: boolean;
}

export interface CosafySource {
    name: string;
    getCurrentTrack(): Promise<CosafyTrack | null>;
    play(): Promise<void>;
    pause(): Promise<void>;
    next(): Promise<void>;
    previous(): Promise<void>;
    subscribe?(refresh: () => void): () => void;
}

let activeSource: CosafySource | null = null;

/** Single integration point for the Spotify playlist / API configured elsewhere. */
export function setCosafySource(source: CosafySource | null) {
    activeSource = source;
}

function formatTime(ms: number) {
    if (!Number.isFinite(ms) || ms <= 0) return "0:00";
    const total = Math.floor(ms / 1000);
    return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

export function CosafyTab() {
    const [track, setTrack] = useState<CosafyTrack | null>(null);
    const [notice, setNotice] = useState<string | null>(null);
    const [sourceName, setSourceName] = useState("Not connected");
    const [, setTick] = useState(0);
    const [playlistUrl, setPlaylistUrl] = useState(() => {
        try {
            return window.localStorage?.getItem("cosa.cosafy.playlistUrl") ?? "";
        } catch {
            return "";
        }
    });
    const [playlist, setPlaylist] = useState<PlaylistInfo | null>(() => readLocal<PlaylistInfo | null>("cosa.cosafy.playlistData", null));
    const [playlistLoading, setPlaylistLoading] = useState(false);
    const [playlistError, setPlaylistError] = useState<string | null>(null);

    async function showPlayer(id: string, title: string) {
        try {
            await VencordNative.csp.requestAddOverride(
                "https://open.spotify.com",
                ["frame-src", "media-src", "img-src", "connect-src"],
                "Cosafy"
            );
        } catch {
            // CSP override unavailable: the embed may be blocked by Discord.
        }
        playPlaylist(id, title);
    }

    async function loadPlaylist(url = playlistUrl) {        const trimmed = url.trim();
        if (!trimmed) {
            setPlaylistError("Paste a Spotify playlist link first.");
            return;
        }
        setPlaylistLoading(true);
        setPlaylistError(null);
        try {
            const data = await VencordNative.cosafy.getPlaylist(trimmed);
            setPlaylist(data);
            setPlaylistUrl(trimmed);
            writeLocal("cosa.cosafy.playlistUrl", trimmed);
            writeLocal("cosa.cosafy.playlistData", JSON.stringify(data));
            const id = playlistId(trimmed);
            if (id) await showPlayer(id, data.title);
        } catch (error) {
            setPlaylistError(error instanceof Error ? error.message : String(error));
        } finally {
            setPlaylistLoading(false);
        }
    }

    function playInSpotify() {
        if (!playlistUrl) return;
        const id = playlistId(playlistUrl);
        if (id) {
            VencordNative.native.openExternal(`spotify:playlist:${id}`)
                .catch(() => void VencordNative.native.openExternal(playlistUrl));
        } else {
            void VencordNative.native.openExternal(playlistUrl);
        }
    }

    useEffect(() => {
        if (playlistUrl) void loadPlaylist(playlistUrl);
        // Only on first mount: later loads are explicit.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useEffect(() => {
        const source = activeSource;
        if (!source) return;
        setSourceName(source.name);
        let cancelled = false;

        const refresh = async () => {
            try {
                const next = await source.getCurrentTrack();
                if (cancelled) return;
                setTrack(next);
                setNotice(null);
            } catch (error) {
                if (!cancelled) setNotice(error instanceof Error ? error.message : String(error));
            }
        };

        void refresh();
        const unsubscribe = source.subscribe?.(() => void refresh());
        const poller = setInterval(refresh, 5000);
        return () => {
            cancelled = true;
            clearInterval(poller);
            unsubscribe?.();
        };
    }, []);

    useEffect(() => {
        const ticker = setInterval(() => setTick(value => value + 1), 1000);
        return () => clearInterval(ticker);
    }, []);

    async function control(action: "toggle" | "next" | "previous") {
        const source = activeSource;
        if (!source || !track) return;
        try {
            setNotice(null);
            if (action === "toggle") {
                if (track.isPlaying) await source.pause();
                else await source.play();
            } else if (action === "next") {
                await source.next();
            } else {
                await source.previous();
            }
        } catch (error) {
            setNotice(error instanceof Error ? error.message : String(error));
        }
    }

    const duration = track?.durationMs ?? 0;
    const progress = track ? Math.min(duration, track.progressMs) : 0;
    const percent = duration > 0 ? (progress / duration) * 100 : 0;

    return (
        <SettingsTab>
            <Heading className={Margins.bottom8}>
                Cosafy <span className="cosa-cosafy__beta">BETA</span>
            </Heading>
            <Paragraph className={Margins.bottom16}>
                Your music, held in the cords. Connect a Spotify playlist source to display the current track.
            </Paragraph>

            <div className="cosa-cosafy__beta-note">
                Beta test of the Cosafy plugin. The Spotify player only plays 30-second excerpts unless a Spotify
                account/player is connected. Use <strong>Play in Spotify</strong> for the full tracks.
            </div>

            <div className="cord-frame cosa-cosafy">
                <div className="cosa-cosafy__inner">
                    <div className="cosa-cosafy__art-wrap">
                        {track?.artUrl ? (
                            <img className="cosa-cosafy__art" src={track.artUrl} alt="" />
                        ) : (
                            <div className="cosa-cosafy__art-fallback" aria-hidden>♪</div>
                        )}
                    </div>
                    <div className="cosa-cosafy__body">
                        <div>
                            <p className="cosa-cosafy__title">{track?.title ?? "Cosafy"}</p>
                            <p className="cosa-cosafy__artist">
                                {track?.artist ?? (activeSource ? `${sourceName} · nothing playing` : "No Spotify playlist connected")}
                            </p>
                        </div>
                        <div className="cosa-cosafy__progress">
                            <span className="cosa-cosafy__time">{formatTime(progress)}</span>
                            <div className="cosa-cosafy__bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(percent)}>
                                <span className="cosa-cosafy__fill" style={{ width: `${percent}%` }} />
                            </div>
                            <span className="cosa-cosafy__time">{formatTime(duration)}</span>
                        </div>
                        <div className="cosa-cosafy__controls">
                            <button type="button" className="cosa-cosafy__btn" disabled={!track} onClick={() => void control("previous")} aria-label="Previous track">⏮</button>
                            <button type="button" className="cosa-cosafy__btn cosa-cosafy__btn--play" disabled={!track} onClick={() => void control("toggle")} aria-label={track?.isPlaying ? "Pause" : "Play"}>
                                {track?.isPlaying ? "⏸" : "▶"}
                            </button>
                            <button type="button" className="cosa-cosafy__btn" disabled={!track} onClick={() => void control("next")} aria-label="Next track">⏭</button>
                            <span className="cosa-cosafy__source">{notice ?? sourceName}</span>
                        </div>
                    </div>
                </div>
            </div>

            <div className="cosa-cosafy__info">
                <p className="cosa-cosafy__info-title">Spotify source</p>
                <p className="cosa-cosafy__info-text">
                    {activeSource
                        ? `Connected to ${sourceName}.`
                        : "No Spotify playback service is configured in this build. The widget is ready: plug the player with setCosafySource() (see cosafy/cosafy.js in the COSA NOSTRA project)."}
                </p>
            </div>

            <div className="cosa-cosafy__playlist">
                <p className="cosa-cosafy__info-title">Spotify playlist</p>
                <div className="cosa-cosafy__playlist-form">
                    <input
                        className="cosa-cosafy__input"
                        value={playlistUrl}
                        onChange={event => setPlaylistUrl(event.target.value)}
                        onKeyDown={event => { if (event.key === "Enter") void loadPlaylist(); }}
                        onPaste={event => {
                            const text = event.clipboardData.getData("text");
                            if (text.includes("open.spotify.com/playlist/")) {
                                event.preventDefault();
                                setPlaylistUrl(text);
                                void loadPlaylist(text);
                            }
                        }}
                        placeholder="https://open.spotify.com/playlist/..."
                        maxLength={500}
                        spellCheck={false}
                    />
                    <button
                        type="button"
                        className="cosa-cosafy__load"
                        onClick={() => void loadPlaylist()}
                        disabled={playlistLoading}
                    >
                        {playlistLoading ? "Reading…" : "Read"}
                    </button>
                </div>
                {playlistError ? <p className="cosa-cosafy__error">{playlistError}</p> : null}
                {playlist ? (
                    <div className="cosa-cosafy__playlist-card">
                        {playlist.thumbnail ? (
                            <CanvasCover dataUrl={playlist.thumbnail} size={52} />
                        ) : (
                            <div className="cosa-cosafy__playlist-fallback">♫</div>
                        )}
                        <div className="cosa-cosafy__playlist-meta">
                            <p className="cosa-cosafy__playlist-title">{playlist.title}</p>
                            <p className="cosa-cosafy__playlist-author">{playlist.author}</p>
                            <div style={{ display: "flex", gap: 10 }}>
                                <button type="button" className="cosa-cosafy__link" onClick={playInSpotify}>
                                    ▶ Play in Spotify
                                </button>
                                <button type="button" className="cosa-cosafy__link" onClick={() => void VencordNative.native.openExternal(playlistUrl)}>
                                    Open
                                </button>
                            </div>
                        </div>
                    </div>
                ) : null}
                <p className="cosa-cosafy__hint">
                    Beta: the official Spotify player opens in the floating Cosafy bar and keeps playing when you
                    leave settings. It only plays 30-second excerpts without a connected Spotify account; use
                    Play in Spotify for complete tracks. Stop ends playback; volume and next track are controlled
                    inside Spotify&apos;s player.
                </p>
            </div>
        </SettingsTab>
    );
}
