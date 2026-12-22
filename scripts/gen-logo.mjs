import fs from "fs";
const base64 = fs.readFileSync("src-tauri/icons/128x128.png").toString("base64");
fs.writeFileSync(
  "discord-fork/src/main/cosaLogo.ts",
  `// Generated from src-tauri/icons/128x128.png. Do not edit manually.\nexport const COSA_LOGO = "data:image/png;base64,${base64}";\n`,
);
console.log(`cosaLogo.ts written (${base64.length} base64 chars)`);
