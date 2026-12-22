// Packages the built GPL fork (discord-fork/dist) into an ASAR archive that
// Discord can load through a small app.asar stub, exactly like Equicord does.
// Usage: node scripts/package-fork.mjs
import fs from "fs";
import path from "path";

const ROOT = path.resolve("discord-fork/dist");
const OUT = path.resolve("artifacts/cosa-nostra-fork.asar");

function walk(dir, prefix = "") {
  const files = new Map();
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      for (const [key, value] of walk(full, rel)) files.set(key, value);
    } else if (entry.isFile()) {
      files.set(rel, fs.readFileSync(full));
    }
  }
  return files;
}

if (!fs.existsSync(ROOT)) {
  console.error("Build the fork first: cd discord-fork && pnpm build");
  process.exit(1);
}

const files = walk(ROOT);
files.set("package.json", Buffer.from(JSON.stringify({ name: "cosa-nostra", main: "patcher.js" })));

const ordered = [...files.keys()].sort();
const header = { files: {} };
const chunks = [];
let offset = 0;

function insert(parts, size, at) {
  let cursor = header.files;
  for (let i = 0; i < parts.length; i += 1) {
    const part = parts[i];
    if (i === parts.length - 1) {
      cursor[part] = { size, offset: String(at) };
    } else {
      cursor[part] ??= { files: {} };
      cursor = cursor[part].files;
    }
  }
}

for (const file of ordered) {
  const content = files.get(file);
  insert(file.split("/"), content.length, offset);
  chunks.push(content);
  offset += content.length;
}

const data = Buffer.concat(chunks);
const json = Buffer.from(JSON.stringify(header));
const padded = Math.ceil(json.length / 4) * 4;
const headerLen = 8 + padded;

const archive = Buffer.alloc(8 + headerLen + data.length);
archive.writeUInt32LE(4, 0);
archive.writeUInt32LE(headerLen, 4);
archive.writeUInt32LE(4 + padded, 8);
archive.writeUInt32LE(json.length, 12);
json.copy(archive, 16);
archive.fill(0x20, 16 + json.length, 16 + padded);
data.copy(archive, 8 + headerLen);

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, archive);

// Self-verification: re-parse the archive and compare every payload.
const check = fs.readFileSync(OUT);
const hlen = check.readUInt32LE(4);
const jlen = check.readUInt32LE(12);
const parsed = JSON.parse(check.subarray(16, 16 + jlen).toString());
function collect(node, prefix = "", out = new Map()) {
  for (const [name, entry] of Object.entries(node.files)) {
    const rel = prefix ? `${prefix}/${name}` : name;
    if (entry.files) collect(entry, rel, out);
    else out.set(rel, { offset: Number(entry.offset), size: entry.size });
  }
  return out;
}
const entries = collect(parsed);
for (const [file, meta] of entries) {
  const start = 8 + hlen + meta.offset;
  const actual = check.subarray(start, start + meta.size);
  if (!actual.equals(files.get(file))) throw new Error(`Verification failed for ${file}`);
}
console.log(`Packaged ${entries.size} files into ${OUT} (${archive.length} bytes), verification OK.`);
