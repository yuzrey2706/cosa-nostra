import { useMemo } from "react";
import { cn } from "./ui";

/**
 * Safe theme preview: a sandboxed iframe with scripts disabled and a strict CSP
 * that blocks every network request, so a theme cannot leak data from preview.
 */
export function ThemePreview({
  css,
  className,
  height = 260,
}: {
  css: string;
  className?: string;
  height?: number;
}) {
  const doc = useMemo(
    () => `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:;" />
<style>
  * { box-sizing: border-box; }
  body { margin: 0; font-family: 'Segoe UI', system-ui, sans-serif; background: #313338; color: #dbdee1; font-size: 12px; overflow: hidden; }
  .app { display: flex; height: ${height}px; }
  .rail { width: 52px; background: #1e1f22; padding: 10px 8px; display: flex; flex-direction: column; gap: 8px; align-items: center; }
  .server { width: 34px; height: 34px; border-radius: 12px; background: #5865f2; }
  .server.alt { background: #3ba55d; border-radius: 50%; }
  .sidebar { width: 150px; background: #2b2d31; padding: 10px; }
  .sidebar h4 { margin: 0 0 10px; font-size: 10px; letter-spacing: .08em; text-transform: uppercase; color: #949ba4; }
  .channel { padding: 5px 7px; border-radius: 5px; color: #949ba4; margin-bottom: 2px; }
  .channel.active { background: #404249; color: #fff; }
  .chat { flex: 1; background: #313338; display: flex; flex-direction: column; min-width: 0; }
  .chat-head { height: 36px; border-bottom: 1px solid #26272b; display: flex; align-items: center; padding: 0 12px; font-weight: 600; color: #f2f3f5; }
  .messages { flex: 1; padding: 10px 12px; display: flex; flex-direction: column; gap: 10px; }
  .msg { display: flex; gap: 8px; }
  .avatar { width: 24px; height: 24px; border-radius: 50%; background: #8b5cf6; flex: none; }
  .msg .name { font-weight: 600; color: #f2f3f5; }
  .msg .text { color: #dbdee1; }
  .composer { margin: 10px 12px; border-radius: 8px; background: #383a40; padding: 9px 10px; color: #6d6f78; }
  .members { width: 116px; background: #2b2d31; padding: 10px; }
  .member { display: flex; gap: 6px; align-items: center; margin-bottom: 8px; color: #b5bac1; }
  .dot { width: 18px; height: 18px; border-radius: 50%; background: #5865f2; }
</style>
<style>${css.replace(/<\/style/gi, "<\\/style")}</style>
</head>
<body>
<div class="app">
  <div class="rail"><div class="server"></div><div class="server alt"></div><div class="server" style="background:#faa61a"></div></div>
  <div class="sidebar">
    <h4>Channels</h4>
    <div class="channel"># general</div>
    <div class="channel active"># design</div>
    <div class="channel"># development</div>
    <div class="channel"># off-topic</div>
  </div>
  <div class="chat">
    <div class="chat-head"># design</div>
    <div class="messages">
      <div class="msg"><div class="avatar"></div><div><div class="name">Luna</div><div class="text">The new palette looks great.</div></div></div>
      <div class="msg"><div class="avatar" style="background:#3ba55d"></div><div><div class="name">Vex</div><div class="text">Violet accents everywhere. Very COSA NOSTRA.</div></div></div>
      <div class="msg"><div class="avatar" style="background:#faa61a"></div><div><div class="name">Nox</div><div class="text">Shipping the theme preview.</div></div></div>
    </div>
    <div class="composer">Message #design</div>
  </div>
  <div class="members"><h4 style="margin:0 0 8px;font-size:10px;color:#949ba4;">ONLINE</h4><div class="member"><div class="dot"></div>Luna</div><div class="member"><div class="dot" style="background:#3ba55d"></div>Vex</div><div class="member"><div class="dot" style="background:#faa61a"></div>Nox</div></div>
</div>
</body>
</html>`,
    [css, height],
  );

  return (
    <iframe
      title="Theme preview"
      sandbox=""
      srcDoc={doc}
      className={cn("w-full rounded-xl border border-edge bg-[#313338]", className)}
      style={{ height }}
    />
  );
}
