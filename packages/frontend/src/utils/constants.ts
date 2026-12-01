/// <reference types="vite/client" />

export const ENV_ADDRESSES = {
  htlc: import.meta.env.VITE_HTLC_ADDRESS as string | undefined,
};

export const NATIVE_TOKEN =
  "0x0000000000000000000000000000000000000000000000000000000000000000";
