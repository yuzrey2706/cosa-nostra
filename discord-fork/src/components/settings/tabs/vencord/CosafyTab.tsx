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
                        : "No Spotify service is configured in this build. The widget is ready: plug the playlist/API with setCosafySource() (see cosafy/cosafy.js in the COSA NOSTRA project)."}
                </p>
            </div>
        </SettingsTab>
    );
}
