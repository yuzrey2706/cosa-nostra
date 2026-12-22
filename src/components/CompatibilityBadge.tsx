import type { CapabilityStatus } from "../types";
import { Badge } from "./ui";

const STATUS: Record<string, { label: string; tone: "success" | "warning" | "danger" | "info" | "neutral" }> = {
  supported: { label: "Supported", tone: "success" },
  partial: { label: "Partially supported", tone: "warning" },
  unsupported: { label: "Unsupported", tone: "danger" },
  untested: { label: "Untested", tone: "info" },
  "needs-update": { label: "Needs update", tone: "warning" },
};

export function CompatibilityBadge({ status }: { status: CapabilityStatus | string }) {
  const entry = STATUS[status] ?? { label: status, tone: "neutral" as const };
  return <Badge tone={entry.tone}>{entry.label}</Badge>;
}
