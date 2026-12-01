import { CompiledContract } from "@midnight-ntwrk/midnight-js-protocol/v9/compact-js";
import path from "node:path";
// import { fileURLToPath } from "node:url";

export {
  Contract,
  ledger,
  pureCircuits,
  type Witnesses,
  type Ledger,
  type ImpureCircuits,
  type PureCircuits
} from "./managed/htlc/contract/index.js";
import { Contract } from "./managed/htlc/contract/index.js";
import { witnesses } from "./witnesses.js";
export * from "./witnesses.js";

// // fileURLToPath decodes %20 etc., so folders with spaces (e.g. "MY PC") work.
// const currentDir = path.dirname(fileURLToPath(import.meta.url));
// export const zkConfigPath = path.resolve(currentDir, "managed", "htlc");

// decodeURIComponent turns %20 back into a space; no Node-only import, so the
// browser bundle (Vite) can build this file too.
const currentDir = path.dirname(
  decodeURIComponent(new URL(import.meta.url).pathname)
);
export const zkConfigPath = path.resolve(currentDir, "managed", "htlc");

export const CompiledHtlcContract = CompiledContract.make(
  "HTLC",
  Contract
).pipe(
  CompiledContract.withWitnesses(witnesses),
  CompiledContract.withCompiledFileAssets(zkConfigPath)
);

export * as htlc from "./managed/htlc/contract/index.js";
