import fs from "fs";
import path from "path";

const dir = path.join(process.env.APPDATA, "com.cosanostra.desktop");
fs.mkdirSync(dir, { recursive: true });
const file = path.join(dir, "settings.json");

let data = {};
try {
  data = JSON.parse(fs.readFileSync(file, "utf8"));
} catch {
  // No settings yet: the Rust loader merges this partial file with defaults.
}

data.updates = { ...(data.updates ?? {}), githubRepo: "yuzrey2706/cosa-nostra" };
fs.writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`);
console.log(`GitHub repository set in ${file}`);
