# Cosafy widget

A compact "held in the cords" music widget: album art, title, artist, progress bar and
play/pause/previous/next controls. It is purely a UI shell: it displays whatever the
configured source adapter returns and never invents a track.

## Files

- `cosafy.html` - demo page with the widget markup.
- `cosafy.css` - Rope Rain palette, reusable `.cord-frame`, responsive layout.
- `cosafy.js` - state, rendering, progress ticking and the `Cosafy.setSource()` adapter.

## Connecting the Spotify playlist

There is **no Spotify/Cosafy service in this repository yet**. The single integration point
is `Cosafy.setSource(source)` (documented at the top of `cosafy.js`):

```js
Cosafy.setSource({
    name: "Spotify",
    async getCurrentTrack() {
        const item = await spotify.getNowPlaying();
        if (!item) return null;
        return {
            title: item.name,
            artist: item.artists.join(", "),
            artUrl: item.albumArt,
            durationMs: item.durationMs,
            progressMs: item.progressMs,
            isPlaying: item.isPlaying
        };
    },
    play: () => spotify.play(),
    pause: () => spotify.pause(),
    next: () => spotify.next(),
    previous: () => spotify.previous(),
    subscribe(refresh) {
        return spotify.onChange(refresh);
    }
});
```

`getCurrentTrack`, `play`, `pause`, `next` and `previous` are required; `subscribe` is
optional and must return an unsubscribe function. The widget polls every 15 seconds and on
every subscribed change.

## Tuning

1. `--cf-accent` - neon violet.
2. `--cf-glass` - smoked glass background.
3. `--cf-rope-overlay` - optional 3D rope PNG (`url("rope.png")`), click-through.
4. `.cord-frame` padding / radius.
5. `.cosafy__art-wrap` size.

## Security

The widget uses `textContent` for all track metadata (no HTML injection), and only renders
image URLs provided by the trusted source adapter.
