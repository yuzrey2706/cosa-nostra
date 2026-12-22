export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return unit === 0 ? `${Math.round(value)} B` : `${value.toFixed(1)} ${units[unit]}`;
}

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return "Unknown";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function categoryLabel(category: string): string {
  const labels: Record<string, string> = {
    interface: "Interface",
    appearance: "Appearance",
    accessibility: "Accessibility",
    productivity: "Productivity",
    utilities: "Utilities",
    notifications: "Notifications",
    "quality-of-life": "Quality of life",
  };
  return labels[category] ?? category;
}

export function permissionLabel(permission: string): string {
  const labels: Record<string, string> = {
    "ui.css": "Inject CSS",
    "ui.dom": "Read/modify interface",
    notifications: "Show notifications",
    "settings.read": "Read settings",
  };
  return labels[permission] ?? permission;
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

/** Converts "#RRGGBB" to the "r g b" channels used by the Tailwind tokens. */
export function hexToRgbChannels(hex: string): string | null {
  const match = /^#([0-9a-f]{6})$/i.exec(hex.trim());
  if (!match) return null;
  const value = parseInt(match[1], 16);
  return `${(value >> 16) & 255} ${(value >> 8) & 255} ${value & 255}`;
}

/** Basic, deterministic CSS formatter used by the theme editor. */
export function formatCss(css: string): string {
  let out = "";
  let indent = 0;
  let inComment = false;
  let inString: string | null = null;
  for (let i = 0; i < css.length; i += 1) {
    const ch = css[i];
    const next = css[i + 1];
    if (inComment) {
      out += ch;
      if (ch === "*" && next === "/") {
        out += next;
        i += 1;
        inComment = false;
      }
      continue;
    }
    if (inString) {
      out += ch;
      if (ch === inString && css[i - 1] !== "\\") inString = null;
      continue;
    }
    if (ch === "/" && next === "*") {
      inComment = true;
      out += "/*";
      i += 1;
      continue;
    }
    if (ch === '"' || ch === "'") {
      inString = ch;
      out += ch;
      continue;
    }
    if (ch === "{") {
      indent += 1;
      out = `${out.trimEnd()} {\n${"  ".repeat(indent)}`;
      continue;
    }
    if (ch === "}") {
      indent = Math.max(0, indent - 1);
      out = `${out.trimEnd()}\n${"  ".repeat(indent)}}\n\n${"  ".repeat(indent)}`;
      continue;
    }
    if (ch === ";") {
      out = `${out.trimEnd()};\n${"  ".repeat(indent)}`;
      continue;
    }
    if (ch === "\n" || ch === "\r" || ch === "\t") continue;
    if (ch === " " && (out.endsWith(" ") || out.endsWith("\n"))) continue;
    out += ch;
  }
  return out
    .replace(/\n{3,}/g, "\n\n")
    .split("\n")
    .map((line) => line.trimEnd())
    .map((line) => (line.trimEnd().endsWith(";") ? line.replace(/^(\s*[-\w]+):\s*/, "$1: ") : line))
    .join("\n")
    .trim()
    .concat("\n");
}
