# COSA NOSTRA plugin API

A plugin is a folder with two required files:

```
my-plugin/
  manifest.json
  index.js
```

Install it from **Plugins → Install from folder**. COSA NOSTRA validates the manifest,
enforces size limits (512 KB per file, 2 MB per package, 50 files), rejects symlinks and
records the SHA-256 of `index.js`. The plugin is refused if the file changes on disk later.

## manifest.json

```json
{
  "id": "my-plugin",
  "name": "My Plugin",
  "version": "1.0.0",
  "author": "You",
  "description": "What it does (max 500 chars).",
  "category": "appearance",
  "permissions": ["ui.css"],
  "minAppVersion": "0.1.0",
  "changelog": [{ "version": "1.0.0", "notes": "Initial release." }]
}
```

- `id`: 1-64 characters, `[a-z0-9._-]`, must start with a letter or digit.
- `version` and `minAppVersion`: semantic versions.
- `category`: `interface`, `appearance`, `accessibility`, `productivity`, `utilities`,
  `notifications` or `quality-of-life`.
- `permissions`: only `ui.css`, `ui.dom`, `notifications`, `settings.read` are accepted.
  Anything else (for example `node`, `network`, `filesystem`) is rejected at install time.

## index.js

The code runs inside Discord's renderer after the COSA NOSTRA core is installed. It receives
a `cosa` object:

| API | Permission | Description |
| --- | --- | --- |
| `cosa.id` | – | Plugin identifier |
| `cosa.has(permission)` | – | Check a declared permission |
| `cosa.injectCSS(css)` | `ui.css` | Appends a `<style>` element owned by the plugin |
| `cosa.onElement(selector, callback)` | `ui.dom` | Observes matching elements |
| `cosa.notify(message)` | `notifications` | Desktop notification (when available) |

```js
cosa.injectCSS(`
  [class*="selected_"] { box-shadow: inset 2px 0 0 #b99aff !important; }
`);
```

There are no Node.js, filesystem, network or Discord module APIs exposed by COSA NOSTRA.

## Security model

Permissions gate the `cosa` API, but plugin code runs in Discord's renderer as ordinary
JavaScript. This is **not a hard sandbox**: only install plugins whose source you trust.
COSA NOSTRA never asks for, stores or forwards Discord credentials or tokens.
