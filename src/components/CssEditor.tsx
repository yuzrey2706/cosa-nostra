import { AlertTriangle, CheckCircle2, Save, Wand2, RotateCcw, ShieldCheck } from "lucide-react";
import type { CssValidation } from "../types";
import { formatCss } from "../lib/format";
import { Button, Textarea, cn } from "./ui";

export function CssEditor({
  value,
  onChange,
  validation,
  onValidate,
  onSave,
  saving = false,
  onReset,
  height = 320,
  readOnly = false,
}: {
  value: string;
  onChange: (value: string) => void;
  validation?: CssValidation | null;
  onValidate?: () => void;
  onSave?: () => void;
  saving?: boolean;
  onReset?: () => void;
  height?: number;
  readOnly?: boolean;
}) {
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <Button size="sm" variant="ghost" onClick={() => onChange(formatCss(value))} disabled={readOnly}>
            <Wand2 className="h-3.5 w-3.5" /> Format
          </Button>
          {onValidate ? (
            <Button size="sm" variant="ghost" onClick={onValidate}>
              <ShieldCheck className="h-3.5 w-3.5" /> Validate
            </Button>
          ) : null}
          {onReset ? (
            <Button size="sm" variant="ghost" onClick={onReset} disabled={readOnly}>
              <RotateCcw className="h-3.5 w-3.5" /> Reset
            </Button>
          ) : null}
        </div>
        {onSave ? (
          <Button size="sm" onClick={onSave} loading={saving} disabled={readOnly}>
            <Save className="h-3.5 w-3.5" /> Save
          </Button>
        ) : null}
      </div>
      <Textarea
        value={value}
        onChange={(event) => onChange(event.target.value)}
        spellCheck={false}
        readOnly={readOnly}
        style={{ height }}
        className={cn("w-full resize-y bg-bg/80", validation && !validation.valid && "border-danger/60")}
        aria-label="CSS editor"
      />
      {validation ? (
        <div className="space-y-1.5 rounded-xl border border-edge bg-surface/50 p-3 text-xs">
          {validation.errors.map((error) => (
            <p key={error} className="flex items-start gap-2 text-danger">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {error}
            </p>
          ))}
          {validation.warnings.map((warning) => (
            <p key={warning} className="flex items-start gap-2 text-warning">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {warning}
            </p>
          ))}
          {validation.valid && validation.warnings.length === 0 ? (
            <p className="flex items-center gap-2 text-success">
              <CheckCircle2 className="h-3.5 w-3.5" /> CSS is valid.
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
