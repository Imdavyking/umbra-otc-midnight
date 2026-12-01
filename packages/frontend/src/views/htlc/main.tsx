import { useMemo, useState } from "react";
import { HtlcAPI } from "@umbra-otc/api";
import ContractGate from "../../components/ContractGate";
import { ActionButton, Card, Field, Mono, copy } from "../../components/ui";
import useMidnightWallet from "../../hookes/useMidnightWallet";
import useObservable from "../../hookes/useObservable";
import { toHex, short, toCoinPublicKeyHex } from "../../lib/utils";
import { NATIVE_TOKEN } from "../../utils/constants";

function HtlcPanel({ api }: { api: HtlcAPI }) {
  const wallet = useMidnightWallet();
  const meRaw = wallet?.walletState.coinPublicKey ?? "";
  // Hex form of the connected wallet's coin public key (used for refunds).
  const me = useMemo(() => {
    try {
      return meRaw ? toCoinPublicKeyHex(meRaw) : "";
    } catch {
      return "";
    }
  }, [meRaw]);
  const { value: s } = useObservable(api.state);

  const [secret, setSecret] = useState<{
    preimageHex: string;
    hashlockHex: string;
  } | null>(null);
  const [amount, setAmount] = useState("");
  const [color, setColor] = useState(NATIVE_TOKEN);
  const [hashlock, setHashlock] = useState("");
  const [claimant, setClaimant] = useState("");
  const [hours, setHours] = useState("24");
  const [preimage, setPreimage] = useState("");

  const nowSec = Math.floor(Date.now() / 1000);

  return (
    <div className="max-w-4xl mx-auto p-6 space-y-6">
      <header>
        <h1 className="text-3xl font-bold">HTLC swap</h1>
        <p className="text-gray-600 mt-1">
          Hash-time-locked escrow. Lock here, the counterparty locks the other
          asset with the same hash, and revealing the secret settles both sides.
        </p>
      </header>

      <div className="grid md:grid-cols-2 gap-6">
        <Card title="1. Secret">
          <ActionButton
            variant="ghost"
            run={async () => setSecret(HtlcAPI.newSecret())}
            done="Secret generated"
          >
            Generate secret + hashlock
          </ActionButton>
          {secret && (
            <div className="space-y-2 text-sm">
              <div>
                <b>Hashlock</b> (share){" "}
                <button
                  className="text-indigo-700"
                  onClick={() => copy(secret.hashlockHex)}
                >
                  copy
                </button>
                <br />
                <Mono>{secret.hashlockHex}</Mono>
              </div>
              <div>
                <b>Preimage</b> (keep secret until claiming){" "}
                <button
                  className="text-indigo-700"
                  onClick={() => copy(secret.preimageHex)}
                >
                  copy
                </button>
                <br />
                <Mono>{secret.preimageHex}</Mono>
              </div>
            </div>
          )}
        </Card>

        <Card title="2. Lock funds">
          <Field
            label="Amount"
            inputMode="numeric"
            value={amount}
            onChange={(e) => setAmount(e.target.value.trim())}
          />
          <Field
            label="Token color (hex, default = native token)"
            value={color}
            onChange={(e) => setColor(e.target.value.trim())}
          />
          <Field
            label="Hashlock (hex)"
            value={hashlock}
            placeholder={secret?.hashlockHex}
            onChange={(e) => setHashlock(e.target.value.trim())}
          />
          <Field
            label="Claimant (shielded address or coin public key)"
            placeholder="mn_shield-addr_… or mn_shield-cpk_… or 64-char hex"
            value={claimant}
            onChange={(e) => setClaimant(e.target.value.trim())}
          />
          <button
            type="button"
            className="text-xs text-indigo-700 disabled:opacity-50"
            disabled={!meRaw}
            onClick={() => setClaimant(meRaw)}
          >
            Use my own key (for testing)
          </button>
          <Field
            label="Expires in (hours)"
            inputMode="numeric"
            value={hours}
            onChange={(e) => setHours(e.target.value.trim())}
          />
          <ActionButton
            disabled={
              !/^\d+$/.test(amount) ||
              !(hashlock || secret) ||
              !claimant ||
              !color ||
              !me
            }
            run={() =>
              api.lock({
                amount: BigInt(amount),
                colorHex: color,
                hashlockHex: hashlock || secret!.hashlockHex,
                claimantCoinPublicKeyHex: toCoinPublicKeyHex(claimant),
                refundCoinPublicKeyHex: me,
                expiry: BigInt(nowSec + Number(hours) * 3600),
              })
            }
            done="Funds locked"
          >
            Lock
          </ActionButton>
          <p className="text-xs text-gray-500">
            Refunds go to your connected wallet after expiry.
          </p>
        </Card>
      </div>

      <Card title="3. Claim">
        <Field
          label="Preimage (hex)"
          value={preimage}
          onChange={(e) => setPreimage(e.target.value.trim())}
        />
        <ActionButton
          disabled={!preimage}
          run={() => api.claim(preimage)}
          done="Claimed. Secret is now public."
        >
          Claim with secret
        </ActionButton>
      </Card>

      <Card title="Locks">
        {!s?.locks.length ? (
          <p className="text-sm text-gray-500">No locks yet.</p>
        ) : (
          <ul className="divide-y text-sm">
            {s.locks.map((l) => {
              const h = toHex(l.hashlock);
              const expired = Number(l.expiry) <= nowSec;
              return (
                <li
                  key={h}
                  className="py-3 flex flex-wrap items-center justify-between gap-3"
                >
                  <div>
                    <Mono>{short(h, 8)}</Mono>
                    <div className="text-gray-600">
                      {l.amount.toString()} · expires{" "}
                      {new Date(Number(l.expiry) * 1000).toLocaleString()}
                      {l.preimage && (
                        <>
                          {" "}
                          · claimed (secret <Mono>{toHex(l.preimage)}</Mono>)
                        </>
                      )}
                    </div>
                  </div>
                  {!l.preimage && (
                    <div className="flex gap-2">
                      <ActionButton
                        variant="ghost"
                        run={() => api.claim(preimage)}
                        disabled={!preimage || expired}
                        done="Claimed"
                      >
                        Claim
                      </ActionButton>
                      <ActionButton
                        variant="ghost"
                        run={() => api.refund(h)}
                        disabled={!expired}
                        done="Refunded"
                      >
                        Refund
                      </ActionButton>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </div>
  );
}

export default function HtlcPage() {
  return (
    <ContractGate kind="htlc" title="HTLC swap">
      {(api) => <HtlcPanel api={api} />}
    </ContractGate>
  );
}
