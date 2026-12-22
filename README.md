# COSA NOSTRA

A premium Windows desktop ecosystem for managing Discord customization: plugins, themes,
backups, diagnostics and verified updates. Built with **Tauri 2 + Rust** and **React +
TypeScript + Vite**, dressed in COSA NOSTRA's obsidian-black / deep-violet / metallic-lavender
identity.

> COSA NOSTRA is not affiliated with or endorsed by Discord Inc. Discord is a trademark of
> Discord Inc. Modifying the Discord client may violate Discord's Terms of Service. The
> integration is experimental and opt-in.

---

## Highlights

- **Installation center** with real Discord detection (Stable, PTB, Canary, Development or a
  custom path), disk-space and permission checks, consent, ASAR backup + SHA-256, patch
  verification, rollback, repair and safe uninstall.
- **Plugin manager**: manifest validation, permission allow-list, size limits, SHA-256
  integrity checks on every load, enable/disable, update, uninstall, changelog.
- **Theme manager**: official COSA NOSTRA theme, sandboxed live preview, CSS validation,
  editor with formatting, import/export, favorites, activation and deletion.
- **Marketplace**: local sample catalog (clearly labeled, not installable) or a real HTTPS
  catalog with download hash verification, zip-slip protections and reporting.
- **Customization center**: accent color, density, animations, transparency, live preview
  and a full custom-CSS editor.
- **Backups**: create, restore (with rollback), export, import, delete; validated archives
  with zip-slip protection. Discord credentials are never included.
- **Diagnostics**: real checks for app version, data folder, Discord clients, core state,
  plugins, permissions, themes, active CSS, updates and disk space; JSON report export.
- **Settings**: general, appearance, plugins, updates, marketplace, Discord path, logs.
- **Updates**: HTTPS feed, semver comparison, SHA-256 verification, optional signature
  metadata. COSA NOSTRA never installs an update silently.
- **Tray support**, close/minimize-to-tray, Windows startup registration, local structured logs.
- **Discord process control**: safe restart and automatic client closure during an install (with consent).
- **In-Discord COSA NOSTRA overlay** (experimental): a session panel showing the active theme and enabled plugins, with a theme toggle and interface reload. Persistent changes stay in the desktop application.

---

## Capability matrix

| Area | Status | Notes |
| --- | --- | --- |
| Discord detection | Implemented & tested | Reads `%LOCALAPPDATA%` branches, picks the latest `app-*` |
| Architecture detection (Electron / Phoenix / unknown) | Implemented & tested | Evidence-based markers; never guesses on conflicting evidence |
| Compatibility matrix | Implemented & tested | Explicit supported / partial / unsupported / untested statuses |
| Phoenix / Rust integration | **Not implemented** | No verified public extension interface in this build; never patched with the Electron loader |
| First-launch onboarding | Implemented | Seven steps, persisted choices |
| ASAR read/write engine | Implemented & tested | Round-trip, modify, unpacked entries, truncation/corruption tests |
| Core install / uninstall / repair | Implemented & tested on synthetic ASAR | **Not validated against a live Discord client** |
| Loader (theme + plugin runtime) | Implemented, experimental | Uses Electron `webContents` APIs; needs a live-client validation pass |
| Plugin manager | Implemented & tested | Local folder install; integrity checked |
| Theme manager + editor | Implemented & tested | CSS validation and safe preview |
| Marketplace | Implemented & tested (local), remote untested | Requires a real endpoint to install |
| Backups | Implemented & tested | Restore rollback, zip-slip protection |
| Diagnostics | Implemented & tested | No sensitive data collected |
| Updates | Implemented & tested (logic) | Needs a configured feed; installer is never auto-run |
| Windows installer | `npm run tauri build` | NSIS + MSI targets configured |

**Honest limitation:** the Discord client integration could not be validated against a live
Discord installation in the development environment. The installer's ASAR patching and
restoration are covered by unit tests on synthetic archives, and the UI labels the
integration as experimental. If you cannot accept that risk, do not install the core; the
plugin, theme, backup and diagnostic modules work without it.

**Phoenix / Rust:** COSA NOSTRA detects Phoenix-style clients from evidence (no `app.asar`,
Phoenix/GPUI markers) and reports them separately. Because no verified public Phoenix
extension interface is known to this build, COSA NOSTRA does **not** attempt to patch
Phoenix clients: the dedicated compatibility view marks direct integration as untested or
unsupported, and the companion features remain available. No Vencord/Electron plugin is
assumed to work on Phoenix.

---

## Requirements

- Windows 10/11 (WebView2 runtime)
- Node.js 20+ and npm
- Rust stable (MSVC toolchain) and Visual Studio Build Tools with the C++ workload

## Development

```powershell
npm install
npm run tauri dev
```

The frontend alone can be previewed with `npm run dev`, but every backend feature will show
a clear "backend unavailable" message: COSA NOSTRA never fakes data in the browser.

## Build the Windows application and installers

```powershell
npm run tauri build
```

Artifacts are written to `src-tauri/target/release/bundle/` (NSIS `.exe` and MSI `.msi`),
with the application executable at `src-tauri/target/release/cosa-nostra.exe`.

## Tests

```powershell
npm test                          # frontend (vitest)
cd src-tauri; cargo test --lib     # backend (40 tests)
```

---

## Project structure

```
cosa-nostra/
  src/
    components/      reusable UI + layout + Toast + CssEditor + ThemePreview
    pages/           Home, Plugins, Themes, Marketplace, Customization,
                     Backups, Diagnostics, Settings, About
    services/        typed Tauri bridge (api.ts)
    hooks/           async data loading, debounce
    lib/             formatting + CSS formatter (tested)
    styles/          design tokens and Tailwind layers
    types.ts         frontend mirror of the Rust models
  src-tauri/
    src/
      commands.rs    typed command surface
      services/      asar, discord, installer, plugins, themes, marketplace,
                     backups, diagnostics, updates, settings, startup
      security.rs    path validation, SHA-256, identifier rules
      storage.rs     atomic JSON storage
      models.rs      shared typed models
      logging.rs     local file logger
    resources/       Discord loader, official theme, sample catalog
    capabilities/    Tauri capability allow-list
  examples/          sample plugin package
  docs/              plugin API and architecture notes
```

---

## Data and privacy

Everything is stored locally under `%APPDATA%\com.cosanostra.desktop`:

- `settings.json`, `runtime.json`
- `plugins/`, `themes/`, `backups/`, `discord/`, `logs/`, `marketplace/`, `updates/`

COSA NOSTRA has **no telemetry** and never reads Discord messages, tokens or account data.
Backups and diagnostic reports only contain application-managed files and technical checks.

## How the Discord integration works

1. Discord is detected read-only and `app.asar` is validated.
2. With explicit consent, the original `app.asar` is copied to the COSA NOSTRA data folder
   and hashed.
3. A small loader is added to the archive and Discord's main entry point requires it.
4. The loader reads `runtime.json` and applies the active CSS theme and enabled plugins to
   Discord windows through documented Electron `webContents` APIs.
5. Uninstall restores the byte-identical backup and verifies its hash. If Discord updated
   in the meantime, the restore is refused unless you explicitly force it.

Full details: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) and
[docs/PLUGIN_API.md](docs/PLUGIN_API.md).

## Configuration formats

- **Update feed** (`updates.feedUrl`): `{ "version": "0.2.0", "notes": "...",
  "url": "https://…/setup.exe", "sha256": "<64 hex>", "signature": "optional" }`
- **Marketplace** (`marketplace.url`): `{ "schema": 1, "generatedAt": "...", "items": [
  { "id", "kind": "plugin|theme", "name", "author", "description", "version",
  "category", "downloads", "permissions", "source", "downloadUrl", "sha256" } ] }`
- **Plugin package**: `manifest.json` + `index.js` (see `examples/sample-plugin`).

## Known limitations

- Client injection is experimental and unverified against live Discord.
- Marketplace installation needs a real HTTPS endpoint; the bundled catalog is sample data.
- Update signature verification is not implemented: only the SHA-256 is verified. The
  downloaded installer is never executed automatically.
- The plugin permission system gates the COSA NOSTRA API but is not a hard JavaScript
  sandbox: plugins are trusted code.

## License

COSA NOSTRA is distributed under the **GNU General Public License v3.0**: the project
includes `discord-fork/`, a fork of Vencord (GPL-3.0-or-later). See `LICENSE`,
`FORK_NOTICE.md` and `discord-fork/NOTICE.md` for attribution. There is no warranty.
