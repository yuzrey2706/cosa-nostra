import { describe, expect, it } from "vitest";
import { categoryLabel, formatBytes, formatCss, formatDate, initials, permissionLabel } from "./format";

describe("format helpers", () => {
  it("formats byte sizes", () => {
    expect(formatBytes(0)).toBe("0 B");
    expect(formatBytes(1023)).toBe("1023 B");
    expect(formatBytes(1024)).toBe("1.0 KB");
    expect(formatBytes(5 * 1024 * 1024)).toBe("5.0 MB");
    expect(formatBytes(-4)).toBe("0 B");
  });

  it("formats dates with a safe fallback", () => {
    expect(formatDate(null)).toBe("Unknown");
    expect(formatDate("not-a-date")).toBe("not-a-date");
    expect(formatDate("2026-01-02T03:04:05Z")).not.toBe("Unknown");
  });

  it("maps labels", () => {
    expect(categoryLabel("quality-of-life")).toBe("Quality of life");
    expect(categoryLabel("mystery")).toBe("mystery");
    expect(permissionLabel("ui.css")).toBe("Inject CSS");
    expect(permissionLabel("root")).toBe("root");
    expect(initials("COSA NOSTRA")).toBe("CN");
    expect(initials("luna")).toBe("L");
  });

  it("formats CSS without breaking strings", () => {
    const formatted = formatCss("body{color:#fff;background:url('a;b.png')}/* keep { this } */");
    expect(formatted).toContain("body {");
    expect(formatted).toContain("color: #fff;");
    expect(formatted).toContain("/* keep { this } */");
    expect(formatted.endsWith("\n")).toBe(true);
  });
});
