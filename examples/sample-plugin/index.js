/*
 * COSA NOSTRA example plugin
 * ------------------------------------------------------------------
 * This file is executed inside Discord's renderer after the COSA
 * NOSTRA core is installed. It receives a `cosa` object:
 *
 *   cosa.id                    plugin identifier
 *   cosa.has(permission)       check a declared permission
 *   cosa.injectCSS(css)        append a <style> element (ui.css)
 *   cosa.onElement(sel, cb)     observe an element (ui.dom)
 *   cosa.notify(message)       desktop notification (notifications)
 *
 * The declared permissions are enforced by the API below, but plugin
 * code is trusted code: install only plugins you trust.
 */
cosa.injectCSS(`
  /* Subtle violet accent on the currently selected channel. */
  [class*="selected_"] {
    box-shadow: inset 2px 0 0 #b99aff !important;
  }
`);
