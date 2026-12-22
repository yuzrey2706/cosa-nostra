/*
 * Cosafy widget
 * ------------------------------------------------------------------
 * Visual-only player shell. It renders whatever a "source" adapter gives it.
 * There is NO fake track: with no source the widget shows an empty state.
 *
 * CONNECTING THE EXISTING SPOTIFY PLAYLIST
 * ---------------------------------------
 * No Spotify/Cosafy service exists in this repository yet. Once the playlist
 * or API configured in the application settings is reachable from this page,
 * plug it in here (this is the only integration point):
 *
 *   Cosafy.setSource({
 *       name: "Spotify",
 *       async getCurrentTrack() {
 *           const item = await spotify.getNowPlaying(); // your existing service
 *           if (!item) return null;
 *           return {
 *               title: item.name,
 *               artist: item.artists.join(", "),
 *               artUrl: item.albumArt,
 *               durationMs: item.durationMs,
 *               progressMs: item.progressMs,
 *               isPlaying: item.isPlaying
 *           };
 *       },
 *       play: () => spotify.play(),
 *       pause: () => spotify.pause(),
 *       next: () => spotify.next(),
 *       previous: () => spotify.previous(),
 *       subscribe(refresh) {
 *           return spotify.onChange(refresh); // return an unsubscribe function
 *       }
 *   });
 *
 * The widget polls the source and re-renders automatically.
 */
(() => {
    "use strict";

    const root = document.getElementById("cosafy");
    const els = {
        art: document.getElementById("cosafy-art"),
        artFallback: document.getElementById("cosafy-art-fallback"),
        title: document.getElementById("cosafy-title"),
        artist: document.getElementById("cosafy-artist"),
        elapsed: document.getElementById("cosafy-elapsed"),
        duration: document.getElementById("cosafy-duration"),
        progress: document.getElementById("cosafy-progress"),
        fill: document.getElementById("cosafy-fill"),
        toggle: document.getElementById("cosafy-toggle"),
        previous: root.querySelector('[data-action="previous"]'),
        next: root.querySelector('[data-action="next"]'),
        source: document.getElementById("cosafy-source")
    };
    if (!root || !els.toggle) return;

    /** @type {any} */
    let source = null;
    /** @type {any} */
    let track = null;
    let fetchedAt = Date.now();
    let unsubscribe = null;
    let ticker = null;
    let poller = null;
    let notice = null;

    const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

    function formatTime(ms) {
        if (!Number.isFinite(ms) || ms <= 0) return "0:00";
        const total = Math.floor(ms / 1000);
        return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
    }

    function currentProgress() {
        if (!track) return 0;
        const elapsed = track.isPlaying ? Date.now() - fetchedAt : 0;
        return clamp((track.progressMs || 0) + elapsed, 0, track.durationMs || 0);
    }

    function render() {
        const hasTrack = Boolean(track);
        els.title.textContent = track?.title ?? "Cosafy";
        els.artist.textContent = track?.artist
            ?? (source ? `${source.name} · aucune lecture en cours` : "Aucune playlist Spotify connectée");

        if (track?.artUrl) {
            els.art.src = track.artUrl;
            els.art.hidden = false;
            els.artFallback.hidden = true;
        } else {
            els.art.hidden = true;
            els.art.removeAttribute("src");
            els.artFallback.hidden = false;
        }

        const progress = currentProgress();
        const duration = track?.durationMs || 0;
        const percent = duration > 0 ? (progress / duration) * 100 : 0;
        els.elapsed.textContent = formatTime(progress);
        els.duration.textContent = formatTime(duration);
        els.fill.style.width = `${percent}%`;
        els.progress.setAttribute("aria-valuenow", String(Math.round(percent)));

        root.dataset.playing = track?.isPlaying ? "true" : "false";
        els.toggle.disabled = !hasTrack;
        els.toggle.setAttribute("aria-label", track?.isPlaying ? "Pause" : "Lecture");
        els.previous.disabled = !hasTrack;
        els.next.disabled = !hasTrack;
        els.source.textContent = notice ?? source?.name ?? "Non connecté";
        els.source.title = notice ?? "";
    }

    async function refresh() {
        if (!source) {
            track = null;
            render();
            return;
        }
        try {
            const next = await source.getCurrentTrack();
            track = next ?? null;
            fetchedAt = Date.now();
            if (!notice) notice = null;
        } catch (error) {
            notice = error instanceof Error ? error.message : String(error);
        }
        render();
    }

    async function control(action) {
        if (!source) return;
        try {
            notice = null;
            if (action === "toggle") {
                if (!track) return;
                if (track.isPlaying) await source.pause();
                else await source.play();
            } else if (action === "next") {
                await source.next();
            } else if (action === "previous") {
                await source.previous();
            }
            await refresh();
        } catch (error) {
            notice = error instanceof Error ? error.message : String(error);
            render();
        }
    }

    els.toggle.addEventListener("click", () => control("toggle"));
    els.previous.addEventListener("click", () => control("previous"));
    els.next.addEventListener("click", () => control("next"));

    ticker = setInterval(() => {
        if (track?.isPlaying) render();
    }, 1000);

    poller = setInterval(refresh, 15000);

    window.addEventListener("beforeunload", () => {
        clearInterval(ticker);
        clearInterval(poller);
        if (unsubscribe) unsubscribe();
    });

    window.Cosafy = {
        setSource(next) {
            if (unsubscribe) unsubscribe();
            source = next ?? null;
            track = null;
            notice = null;
            unsubscribe = source?.subscribe?.(() => { void refresh(); }) ?? null;
            void refresh();
        },
        refresh,
        getTrack: () => track
    };

    render();
})();
