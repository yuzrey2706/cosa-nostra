# Architecture

## Process model

```
┌──────────────────────────── COSA NOSTRA (Tauri 2) ────────────────────────────┐
│  React + TypeScript UI (WebView2)                                              │
│        │ typed invoke() calls (src/services/api.ts)                           │
│        ▼                                                                      │
│  Rust command layer (src-tauri/src/commands.rs)                                │
│        │                                                                      │
│        ├── installer ──► asar engine ──► Discord app.asar                     │
│        ├── plugins / themes ──► runtime.json ──► Discord loader                │
│        ├── backups / diagnostics / updates / marketplace                       │
│        └── storage (atomic JSON) + security (paths, hashes)                    │
└───────────────────────────────────────────────────────────────────────────────┘
```

The frontend never touches the filesystem directly. Every operation goes through a typed
Tauri command and returns either a typed model or a human-readable `AppError`. The UI
contains no mock backend: in a browser it reports that the backend is unavailable.

## Modules

| Module | Responsibility |
| --- | --- |
| `commands.rs` | Command surface, DTOs, version injection |
| `storage.rs` | Atomic JSON writes (temp file + rename), safe deletion, directory copy |
| `security.rs` | Identifier validation, path containment, SHA-256, size formatting |
| `models.rs` | Shared serializable models (`camelCase` over the IPC boundary) |
| `services/discord.rs` | Read-only Discord detection and resources validation |
| `services/compatibility.rs` | Architecture detection (Electron/Phoenix/unknown) and capability matrix |
| `services/asar.rs` | ASAR parse/serialize with a flat file map |
| `services/installer.rs` | Consent, checks, backup, patch, verify, rollback, repair, uninstall |
| `services/plugins.rs` | Manifest validation, permission allow-list, integrity, lifecycle |
| `services/themes.rs` | Built-in theme, CSS validation, CRUD, activation, export |
| `services/marketplace.rs` | Local/remote catalogs, verified downloads, reports |
| `services/backups.rs` | ZIP archives, manifest, safe extraction, restore rollback |
| `services/diagnostics.rs` | Read-only health checks and report export |
| `services/updates.rs` | Feed fetching, semver evaluation, hash-verified download |
| `services/settings.rs` | Defaults, tolerant merge of older configs, validation |
| `services/startup.rs` | HKCU Run entry for launch-on-startup (transparent) |
| `logging.rs` | Local rolling log file, readable from Settings |

## Storage

`%APPDATA%\com.cosanostra.desktop`:

```
settings.json          user preferences
runtime.json           snapshot consumed by the Discord loader
plugins/installed.json registry + plugins/<id>/
themes/<id>/           theme.json + theme.css
backups/               <id>.cnbackup ZIP archives
discord/<id>.json      patch state (backup hash, original/patched hashes, entry point)
logs/cosa-nostra.log
marketplace/           reports and staging
updates/               verified downloaded installers
```

JSON with atomic writes was chosen over SQLite: the data is small, human-inspectable, easy
to back up as a single archive, and requires no schema migrations. SQLite would be
introduced only if query volume or concurrent writes demanded it.

## Discord installation lifecycle

1. Detect `app-*` folders per branch, keep the highest semver, validate `resources/app.asar`.
2. Refuse if already managed, if free space is insufficient, or the folder is not writable.
3. Copy `app.asar` to the data folder and verify its SHA-256.
4. Patch in memory: add the loader, prepend `require(...)` to the real `main` entry.
5. Re-parse the patched archive and verify the marker before writing.
6. Commit with an old/new rename dance; on failure the old file is restored.
7. Persist patch state (original hash, patched hash, backup path/hash).
8. Uninstall verifies the backup, refuses to overwrite a Discord update it did not produce,
   restores the exact bytes and re-verifies the original hash.

## Plugin runtime

`runtime.json` contains the active theme CSS and the enabled, integrity-checked plugin sources
with their declared permissions. The loader attaches to Discord windows on creation and on
`dom-ready`, injects CSS with `insertCSS`, and executes each plugin inside a wrapper that
provides a minimal `cosa` API. Permissions are checked on every API call.

## Security boundaries

- Discord credentials, tokens and messages are never read, logged or backed up.
- Installer writes are limited to the validated Discord resources directory and the
  application data directory.
- Path traversal is blocked for storage keys, plugin packages, marketplace packages and
  backup extraction (zip-slip test included).
- Plugin and marketplace downloads require SHA-256 integrity; URL schemes are restricted.
- Theme previews run in a sandboxed iframe with scripts disabled and a network-blocking CSP.
- Plugin permissions gate the API but are not a JavaScript sandbox: plugins are trusted code.

## Testing

- Rust: 40 unit tests covering ASAR round-trips, installer/restore, path traversal, plugin
  validation and tampering, CSS validation, backup restore and zip-slip, settings,
  diagnostics and update evaluation.
- Frontend: Vitest for formatting/CSS helpers; TypeScript strict build and Vite production build.
- GUI and live Discord behaviour cannot be exercised in this environment and are explicitly
  documented as unverified rather than claimed as working.
