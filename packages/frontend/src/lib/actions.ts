import {
  filter,
  firstValueFrom,
  interval,
  map,
  take,
  timeout,
  throwError,
} from "rxjs";
import { dappConnectorProofProvider } from "@midnight-ntwrk/midnight-js-dapp-connector-proof-provider";
import { CostModel } from "@midnight-ntwrk/midnight-js-protocol/v9";
import semver from "semver";
import type {
  ConnectedAPI,
  InitialAPI,
} from "@midnightntwrk/dapp-connector-api";
import { levelPrivateStateProvider } from "@midnight-ntwrk/midnight-js-level-private-state-provider";
import { FetchZkConfigProvider } from "@midnight-ntwrk/midnight-js-fetch-zk-config-provider";
import { indexerPublicDataProvider } from "@midnight-ntwrk/midnight-js-indexer-public-data-provider";
import {
  createLedger9MidnightProvider,
  createLedger9ProofProvider,
  createLedger9WalletProvider,
} from "@midnight-ntwrk/midnight-js-types";
import { Transaction } from "@midnight-ntwrk/midnight-js-protocol/v9";
import type { HtlcProviders } from "@umbra-otc/api";
import type { BaseProviders, WalletAndProvider } from "./common-types";

// "undeployed" is the local devnet; use "preview" for Midnight Preview.
const NETWORK_ID = import.meta.env.VITE_NETWORK_ID || "undeployed";
const COMPATIBLE_CONNECTOR_API_VERSION = "4.x";

const toHex = (b: Uint8Array) =>
  Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
const fromHex = (h: string) =>
  Uint8Array.from(h.match(/.{1,2}/g)!.map((x) => parseInt(x, 16)));

const findLace = (): Promise<InitialAPI> =>
  firstValueFrom(
    interval(100).pipe(
      map(() => {
        const wallets = Object.values(window.midnight ?? {}) as InitialAPI[];
        return (
          wallets.find((w) => /lace/i.test(w.name ?? "")) ??
          (wallets.length === 1 ? wallets[0] : undefined)
        );
      }),
      filter((api): api is InitialAPI => !!api),
      take(1),
      timeout({
        first: 10_000,
        with: () =>
          throwError(
            () =>
              new Error(
                `Could not find Midnight Lace wallet. Found: ${
                  Object.values(window.midnight ?? {})
                    .map((w: any) => w?.name)
                    .join(", ") || "none"
                }`,
              ),
          ),
      }),
    ),
  ).then((api) => {
    if (
      !semver.satisfies(api.apiVersion, COMPATIBLE_CONNECTOR_API_VERSION, {
        includePrerelease: true,
      })
    ) {
      throw new Error(
        `Incompatible Lace connector: require '${COMPATIBLE_CONNECTOR_API_VERSION}', got '${api.apiVersion}'.`,
      );
    }
    return api;
  });

export const initialWalletAndProviders =
  async (): Promise<WalletAndProvider> => {
    const lace = await findLace();
    const wallet: ConnectedAPI = await lace.connect(NETWORK_ID);
    const cfg = await wallet.getConfiguration();
    const addrs = await wallet.getShieldedAddresses();

    // ZK artifacts served from site root: /keys/<circuit>.prover, /zkir/<circuit>.bzkir

    const zkConfigProvider = new FetchZkConfigProvider<string>(
      window.location.origin,
      { fetchFunc: fetch.bind(window) },
    );

    const providers: BaseProviders = {
      zkConfigProvider,
      // Proving is delegated to the wallet, which fetches key material through our zkConfigProvider
      proofProvider: await dappConnectorProofProvider(
        wallet,
        zkConfigProvider,
        CostModel.initialCostModel(),
      ),
      publicDataProvider: indexerPublicDataProvider(
        cfg.indexerUri,
        cfg.indexerWsUri,
      ), // deprecated overload, still works
      walletProvider: createLedger9WalletProvider({
        balanceTx: async (tx, _ttl) => {
          const res = await wallet.balanceUnsealedTransaction(
            toHex(tx.serialize()),
          );
          return fromHex(res.tx);
        },
        getCoinPublicKey: () => addrs.shieldedCoinPublicKey,
        getEncryptionPublicKey: () => addrs.shieldedEncryptionPublicKey,
      }),
      midnightProvider: createLedger9MidnightProvider(async (tx) => {
        const bytes = tx.serialize();
        await wallet.submitTransaction(toHex(bytes));
        const decoded = Transaction.deserialize(
          "signature",
          "proof",
          "binding",
          bytes,
        );
        return decoded.identifiers()[0];
      }),
      config: { networkId: NETWORK_ID, ttlSeconds: 600 },
    };

    return { wallet, providers };
  };

// ---------------------------------------------------------------------------
// Private-state password: auto-generated, persisted in localStorage, no UI
// ---------------------------------------------------------------------------

const MIN_PASSWORD_LENGTH = 16;
const GENERATED_PASSWORD_LENGTH = 32;
const PASSWORD_STORAGE_KEY = `umbra:private-state-password:${NETWORK_ID}`;

const LOWER = "abcdefghijklmnopqrstuvwxyz";
const UPPER = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const DIGITS = "0123456789";
const SPECIAL = "!@#$%^&*-_+=?";
const ALL_CHARS = LOWER + UPPER + DIGITS + SPECIAL;

// Unbiased random integer in [0, max) using rejection sampling.
const randomInt = (max: number): number => {
  const limit = Math.floor(0x100000000 / max) * max;
  const buf = new Uint32Array(1);
  do {
    crypto.getRandomValues(buf);
  } while (buf[0] >= limit);
  return buf[0] % max;
};

const randomChar = (set: string): string => set[randomInt(set.length)];

const generatePassword = (): string => {
  // Guarantee one character from every class, fill the rest from all classes.
  const chars = [
    randomChar(LOWER),
    randomChar(UPPER),
    randomChar(DIGITS),
    randomChar(SPECIAL),
  ];
  while (chars.length < GENERATED_PASSWORD_LENGTH) {
    chars.push(randomChar(ALL_CHARS));
  }
  // Fisher-Yates shuffle so the guaranteed characters aren't always first.
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join("");
};

// Mirrors the library rule: min length + at least 3 of 4 character classes.
const isValidPassword = (pw: string): boolean => {
  if (pw.length < MIN_PASSWORD_LENGTH) return false;
  const classes = [/[A-Z]/, /[a-z]/, /[0-9]/, /[^A-Za-z0-9]/].filter((re) =>
    re.test(pw),
  ).length;
  return classes >= 3;
};

const readStoredPassword = (): string | undefined => {
  try {
    const v = window.localStorage.getItem(PASSWORD_STORAGE_KEY);
    return v && isValidPassword(v) ? v : undefined; // old weak ones get replaced
  } catch {
    return undefined; // storage blocked (private mode, etc.)
  }
};

const writeStoredPassword = (value: string) => {
  try {
    window.localStorage.setItem(PASSWORD_STORAGE_KEY, value);
  } catch {
    /* ignore: password still lives in memory for this session */
  }
};

// Order: in-memory cache -> localStorage -> generate + save.
let cachedPassword: string | undefined;

const privateStoragePasswordProvider = async (): Promise<string> => {
  if (cachedPassword) return cachedPassword;

  const stored = readStoredPassword();
  if (stored) return (cachedPassword = stored);

  const fresh = generatePassword();
  writeStoredPassword(fresh);
  return (cachedPassword = fresh);
};

export const withPrivateState = <P = HtlcProviders>(
  base: BaseProviders,
  storeName: string,
): P =>
  ({
    ...base,
    privateStateProvider: levelPrivateStateProvider<string>({
      privateStateStoreName: storeName,
      accountId: base.walletProvider.getCoinPublicKey(),
      privateStoragePasswordProvider,
    }),
  }) as unknown as P;

export type { HtlcProviders };
