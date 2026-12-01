export const toHex = (b: Uint8Array) =>
  Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");

export const short = (hex: string, n = 8) =>
  hex.length > n * 2 + 2 ? `${hex.slice(0, n)}…${hex.slice(-n)}` : hex;

export const errMsg = (e: unknown) =>
  e instanceof Error ? e.message : String(e);

/** localStorage that never throws (private windows, blocked storage). */
export const store = {
  get(k: string): string | null {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  set(k: string, v: string) {
    try {
      localStorage.setItem(k, v);
    } catch {
      /* ignore */
    }
  },
};

// ---------------------------------------------------------------------------
// Shielded coin public key parsing (Bech32m / hex -> 64-char hex)
// ---------------------------------------------------------------------------

const CHARSET = "qpzry9x8gf2tvdw0s3jn54khce6mua7l";
const BECH32M_CONST = 0x2bc830a3;

const polymod = (values: number[]): number => {
  const GEN = [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3];
  let chk = 1;
  for (const v of values) {
    const top = chk >>> 25;
    chk = ((chk & 0x1ffffff) << 5) ^ v;
    for (let i = 0; i < 5; i++) if ((top >>> i) & 1) chk ^= GEN[i];
  }
  return chk >>> 0;
};

const hrpExpand = (hrp: string): number[] => [
  ...Array.from(hrp, (c) => c.charCodeAt(0) >> 5),
  0,
  ...Array.from(hrp, (c) => c.charCodeAt(0) & 31),
];

/** Bech32m decode with no 90-char limit (Midnight addresses are longer). */
const bech32mDecode = (str: string): { hrp: string; bytes: Uint8Array } => {
  const s = str.trim().toLowerCase();
  const pos = s.lastIndexOf("1");
  if (pos < 1 || pos + 7 > s.length)
    throw new Error("Not a valid Bech32m string");
  const hrp = s.slice(0, pos);
  const data = Array.from(s.slice(pos + 1), (c) => {
    const i = CHARSET.indexOf(c);
    if (i < 0) throw new Error("Invalid character in address");
    return i;
  });
  if (polymod([...hrpExpand(hrp), ...data]) !== BECH32M_CONST)
    throw new Error("Address checksum failed (typo or wrong format)");
  // 5-bit groups -> 8-bit bytes (drop the 6 checksum symbols)
  let acc = 0,
    bits = 0;
  const out: number[] = [];
  for (const v of data.slice(0, -6)) {
    acc = (acc << 5) | v;
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      out.push((acc >> bits) & 0xff);
    }
  }
  return { hrp, bytes: Uint8Array.from(out) };
};

/**
 * Accepts a shielded coin public key as 64-char hex (optional 0x),
 * `mn_shield-cpk_...`, or a full shielded address `mn_shield-addr_...`
 * (its first 32 bytes are the coin public key). Returns 64-char hex.
 */
export const toCoinPublicKeyHex = (input: string): string => {
  const v = input.trim();
  const hex = v.replace(/^0x/i, "");
  if (/^[0-9a-fA-F]{64}$/.test(hex)) return hex.toLowerCase();

  if (v.startsWith("mn_addr_"))
    throw new Error(
      "That is an unshielded address (mn_addr_…). Use the shielded coin public key (mn_shield-cpk_…) or shielded address (mn_shield-addr_…).",
    );
  if (!v.startsWith("mn_shield-"))
    throw new Error(
      "Expected 64 hex chars, mn_shield-cpk_… or mn_shield-addr_…",
    );

  const { hrp, bytes } = bech32mDecode(v);
  if (hrp.startsWith("mn_shield-cpk") && bytes.length === 32)
    return toHex(bytes);
  if (hrp.startsWith("mn_shield-addr") && bytes.length >= 32)
    return toHex(bytes.slice(0, 32));
  throw new Error(`Unexpected key format (${hrp}, ${bytes.length} bytes)`);
};
