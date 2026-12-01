#!/usr/bin/env node
/**
 * Copies the ZK artifacts the browser's FetchZkConfigProvider needs into the frontend:
 *
 *   <target>/keys/<circuit>.{prover,verifier}
 *   <target>/zkir/<circuit>.bzkir
 *   <target>/compiler/contract-info.json   (HTLC only; Midnight.js 5 reads it to learn the era)
 *
 * Circuit names are unique across the contracts, so keys/ and zkir/ share one folder.
 * Usage: node copy-zk-keys.js [targetDir]    (default: packages/frontend/public)
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..", "..");
const managedCandidates = [
  path.join(root, "packages", "contracts", "src", "managed"),
  path.join(root, "packages", "contracts", "dist", "managed"),
];
const managed = managedCandidates.find((p) => fs.existsSync(p));
const target = path.resolve(
  process.argv[2] ?? path.join(root, "packages", "frontend", "public"),
);

if (!managed) {
  console.error(
    "❌ No compiled contracts found. Run `yarn compact && yarn build` first.",
  );
  process.exit(1);
}

const seen = new Map(); // filename -> contract, to detect collisions
let copied = 0;
for (const contract of fs.readdirSync(managed)) {
  for (const kind of ["keys", "zkir"]) {
    const src = path.join(managed, contract, kind);
    if (!fs.existsSync(src)) continue;
    const dst = path.join(target, kind);
    fs.mkdirSync(dst, { recursive: true });
    for (const file of fs.readdirSync(src)) {
      const key = `${kind}/${file}`;
      if (seen.has(key)) {
        console.error(
          `❌ Circuit name collision: ${key} exists in ${seen.get(key)} and ${contract}`,
        );
        process.exit(1);
      }
      seen.set(key, contract);
      fs.copyFileSync(path.join(src, file), path.join(dst, file));
      copied++;
    }
  }
}

// The frontend only talks to the HTLC contract, so only its compiler folder is served.
const compilerSrc = path.join(managed, "htlc", "compiler");
if (fs.existsSync(compilerSrc)) {
  const dst = path.join(target, "compiler");
  fs.mkdirSync(dst, { recursive: true });
  for (const file of fs.readdirSync(compilerSrc)) {
    fs.copyFileSync(path.join(compilerSrc, file), path.join(dst, file));
    copied++;
  }
} else {
  console.warn(
    `⚠️  ${compilerSrc} not found; the frontend will fail with an "era" error.`,
  );
}

console.log(`✅ Copied ${copied} files from ${managed} to ${target}`);
