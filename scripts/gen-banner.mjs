import fs from "fs";
const base64 = fs.readFileSync("artifacts/cosa-banner-1000.jpg").toString("base64");
fs.writeFileSync(
  "discord-fork/src/components/settings/tabs/vencord/cosaBanner.ts",
  `// Generated from the official COSA NOSTRA banner (compressed). Do not edit manually.\nexport const COSA_BANNER = "data:image/jpeg;base64,${base64}";\n`,
);
console.log(`cosaBanner.ts written (${base64.length} base64 chars)`);
