#!/usr/bin/env node
import { spawn } from "node:child_process";
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..", "..");
const cliDir = path.join(root, "packages", "cli");

// Load <root>/.env (WALLET_SEED etc.) so the launcher inherits it
try {
  process.loadEnvFile(path.join(root, ".env"));
} catch {}

const flag = process.argv.find((a) => a.startsWith("--network="));
const network =
  flag?.slice("--network=".length) ?? process.env.MIDNIGHT_NETWORK ?? "local";

if (process.argv.includes("--help") || process.argv.includes("-h")) {
  console.log(`Wallet balance

Usage: npm run balance [-- --network=local|preview|preprod|custom]

Syncs the wallet, prints its unshielded address, tNIGHT balance and DUST balance,
then exits. Nothing is submitted. Default network: local (a genesis wallet; set
MIDNIGHT_LOCAL_ROLE to pick another). On public networks the wallet comes from
WALLET_SEED in the repo-root .env, or ~/.umbra-otc/<network>.json.
Requires a built CLI (corepack yarn workspace @umbra-otc/cli build).`);
  process.exit(0);
}

if (!fs.existsSync(path.join(cliDir, "dist", "launcher", "launcher.js"))) {
  console.error(
    "❌ CLI not built. Run: corepack yarn workspace @umbra-otc/cli build",
  );
  process.exit(1);
}

console.log(
  `🌙 Syncing wallet on ${network} (public networks can take a few minutes)...\n`,
);
// The launcher's `balance` mode is read-only. (The old BALANCE_ONLY variable was never read,
// so this script used to start the launcher in its default `new` mode and deploy a contract.)
const child = spawn("node", ["dist/launcher/launcher.js", "balance"], {
  cwd: cliDir,
  stdio: "inherit",
  env: { ...process.env, MIDNIGHT_NETWORK: network },
});
child.on("exit", (code) => process.exit(code ?? 1));
