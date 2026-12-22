# Vencord inspiration & licence notes

COSA NOSTRA studies the publicly available Vencord project (GPL-3.0) for **concepts and
feature ideas only**. No Vencord source code is copied into COSA NOSTRA. Reimplementations
must be original, and any future code reuse would require the whole distribution to comply
with the GPL-3.0 and to preserve the original copyright notices.

Local reference checkout inspected: `F:\Vencord-main\Vencord-main` (170 plugin folders).

## Architectural difference

Vencord patches Discord's renderer and resolves internal webpack modules to alter behaviour.
COSA NOSTRA's current Electron loader injects CSS and runs permission-gated plugin scripts
through Electron `webContents` APIs. Many Vencord features depend on Discord internals that
COSA NOSTRA does not expose today. Building that module-access layer is a separate,
high-risk project that requires live-client testing.

## Concept mapping (honest status)

| Vencord concept | COSA NOSTRA equivalent | Status |
| --- | --- | --- |
| Theme / CSS management | Theme manager + CSS editor + sandboxed preview | Implemented |
| Plugin enable/disable | Plugin manager with manifests and integrity checks | Implemented |
| Plugin settings UI | Plugin details, permissions, changelog | Partial (no per-plugin settings form yet) |
| Client patching | ASAR installer with backup, verify, rollback | Implemented, experimental (not live-tested) |
| Backup/restore of config | Backup center (.cnbackup) | Implemented |
| Settings sync/export | Configuration export via backups | Implemented |
| Webpack module patching | None | Not implemented |
| Native Discord setting overrides | None (explicitly refused) | Not implemented |
| 170+ feature plugins | Real plugins only; no inflated catalogue | Not implemented |

## Roadmap inspired by the catalogue

Original equivalents to design and test progressively:

1. Per-plugin settings schema and generated settings forms.
2. A controlled module-access API with explicit review and capabilities.
3. More CSS-based appearance plugins (compact messages, custom fonts, role colours).
4. Local productivity features that do not touch Discord internals (notes, bookmarks,
   snippets, presets).
5. Compatibility and conflict detection against other client mods (Equicord, Vencord,
   BetterDiscord) so COSA NOSTRA never overwrites them.

## Licence compliance checklist

- Keep this attribution document with the project.
- Never paste Vencord code without adopting GPL-3.0 and preserving notices.
- Do not use Vencord trademarks as COSA NOSTRA branding.
- Verify the licence of every third-party plugin before importing it.
