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
        const raw = localStorage.getItem(key);
        return raw ? JSON.parse(raw) as T : fallback;
    } catch {
        return fallback;
    }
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
            return localStorage.getItem("cosa.cosafy.playlistUrl") ?? "";
        } catch {
            return "";
        }
    });
    const [playlist, setPlaylist] = useState<PlaylistInfo | null>(() => readLocal<PlaylistInfo | null>("cosa.cosafy.playlistData", null));
    const [playlistLoading, setPlaylistLoading] = useState(false);
    const [playlistError, setPlaylistError] = useState<string | null>(null);

    async function loadPlaylist(url = playlistUrl) {
        const trimmed = url.trim();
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
            localStorage.setItem("cosa.cosafy.playlistUrl", trimmed);
            localStorage.setItem("cosa.cosafy.playlistData", JSON.stringify(data));
        } catch (error) {
            setPlaylistError(error instanceof Error ? error.message : String(error));
        } finally {
            setPlaylistLoading(false);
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
            <Heading className={Margins.bottom8}>Cosafy</Heading>
            <Paragraph className={Margins.bottom16}>
                Your music, held in the cords. Connect a Spotify playlist source to display the current track.
            </Paragraph>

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
                            <button type="button" className="cosa-cosafy__link" onClick={() => void VencordNative.native.openExternal(playlistUrl)}>
                                Open in Spotify
                            </button>
                        </div>
                    </div>
                ) : null}
                <p className="cosa-cosafy__hint">
                    The playlist name, author and cover are read through Spotify&apos;s public oEmbed endpoint by the
                    Electron main process (no token, no CSP issue). Playing the tracks requires the Spotify player service.
                </p>
            </div>
        </SettingsTab>
    );
}
