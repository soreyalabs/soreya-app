"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { usePublicClient, useSwitchChain, useWaitForTransactionReceipt, useWriteContract } from "wagmi";
import { erc20Abi, type Hex } from "viem";
import { activeChain, explorerAddress, explorerTx } from "@/lib/config";
import { abiArgs, eq, staticChecks } from "@/lib/agent/verify";
import { friendlyError, shortAddr } from "@/lib/format";
import type { PlanStep, TxPlan } from "@/lib/agent/types";
import { useClientAccount } from "@/hooks/useAccountState";

type StepRun = { state: "idle" | "checking" | "signing" | "pending" | "confirmed" | "failed"; hash?: Hex; note?: string };

export function PlanCard({ plan }: { plan: TxPlan }) {
  const { address, chainId, isConnected } = useClientAccount();
  const { switchChain, isPending: switching } = useSwitchChain();
  const pub = usePublicClient({ chainId: activeChain.id });
  const qc = useQueryClient();
  const { writeContractAsync } = useWriteContract();
  const [reviewed, setReviewed] = useState(false);
  const [runs, setRuns] = useState<Record<number, StepRun>>({});
  const [now, setNow] = useState(() => Date.now());
  const problems = useMemo(() => staticChecks(plan), [plan]);
  const current = plan.steps.find((s) => runs[s.index]?.state !== "confirmed");
  const cur = current ? runs[current.index] : undefined;
  const receipt = useWaitForTransactionReceipt({ hash: cur?.state === "pending" ? cur.hash : undefined, chainId: plan.chainId });
  const allDone = plan.steps.every((s) => runs[s.index]?.state === "confirmed");
  const started = plan.steps.some((s) => runs[s.index]?.hash);
  const expired = !started && now > plan.expiresAt;

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  useEffect(() => {
    if (!current || cur?.state !== "pending" || !receipt.data) return;
    const ok = receipt.data.status === "success";
    setRuns((r) => ({ ...r, [current.index]: { ...r[current.index], state: ok ? "confirmed" : "failed", note: ok ? undefined : "The transaction reverted on-chain. No further steps will run." } }));
    qc.invalidateQueries();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [receipt.data]);
  const set = (i: number, s: StepRun) => setRuns((r) => ({ ...r, [i]: s }));

  const sign = async (s: PlanStep) => {
    if (!pub || !address) return;
    set(s.index, { state: "checking" });
    // Fresh simulation at the latest block, from the connected account, right before the wallet prompt.
    try {
      await pub.simulateContract({ address: s.to, abi: erc20Abi, functionName: s.functionName, args: abiArgs(s), account: address });
    } catch (e) {
      set(s.index, { state: "failed", note: `Fresh simulation failed, so the wallet was not opened: ${friendlyError(e)}` });
      return;
    }
    set(s.index, { state: "signing" });
    try {
      const hash = await writeContractAsync({ address: s.to, abi: erc20Abi, functionName: s.functionName, args: abiArgs(s), chainId: plan.chainId, account: address });
      if (plan.action === "deposit") {
        try {
          localStorage.setItem(`soreya.deposit.pending.${activeChain.id}`, hash);
        } catch {}
      }
      set(s.index, { state: "pending", hash });
    } catch (e) {
      set(s.index, { state: "failed", note: friendlyError(e) });
    }
  };

  // Blocking conditions, most fundamental first.
  const block: string | null = problems.length
    ? "This plan failed verification and cannot be signed."
    : !isConnected
      ? "Connect the wallet this plan was made for."
      : !eq(address, plan.account)
        ? `This plan is for ${shortAddr(plan.account)}, but ${shortAddr(address)} is connected.`
        : chainId !== plan.chainId
          ? "wrong_chain"
          : expired
            ? "This plan is older than 2 minutes. Ask the agent for a new one."
            : null;
  const left = Math.max(0, Math.ceil((plan.expiresAt - now) / 1000));

  return (
    <section className={`plan ${allDone ? "plan--done" : ""} ${block && block !== "wrong_chain" ? "plan--blocked" : ""}`} aria-label={`Transaction plan: ${plan.summary}`}>
      <header className="plan__head">
        <div>
          <p className="plan__kind">Unsigned {plan.action} plan</p>
          <p className="plan__sum">{plan.summary}</p>
        </div>
        <span className={`plan__ttl mono ${expired ? "is-exp" : ""}`}>{allDone ? "Complete" : started ? "In progress" : expired ? "Expired" : `Valid ${left}s`}</span>
      </header>

      <dl className="plan__grid">
        <div>
          <dt>Network</dt>
          <dd>
            {plan.network} · chain {plan.chainId}
          </dd>
        </div>
        <div>
          <dt>Wallet</dt>
          <dd className="mono">{plan.account}</dd>
        </div>
        {plan.lines.map((l) => (
          <div key={l.label}>
            <dt>{l.label}</dt>
            <dd className="mono" title={l.raw}>
              {l.value}
              {l.raw && <span className="plan__raw">{l.raw.length > 40 ? "maximum value" : l.raw} base units</span>}
            </dd>
          </div>
        ))}
      </dl>

      <ol className="plan__steps">
        {plan.steps.map((s) => {
          const r = runs[s.index];
          const isCur = current?.index === s.index;
          return (
            <li key={s.index} className={`pstep pstep--${r?.state ?? "idle"} ${isCur ? "is-cur" : ""}`}>
              <div className="pstep__top">
                <span className="pstep__n mono">{s.index}</span>
                <div className="pstep__body">
                  <p className="pstep__title">{s.title}</p>
                  <p className="mono muted pstep__fn">
                    {s.target}.{s.functionName}({s.args.join(", ")})
                  </p>
                  <p className="mono pstep__to">
                    to{" "}
                    {explorerAddress(s.to) ? (
                      <a className="inline-link" href={explorerAddress(s.to)} target="_blank" rel="noreferrer">
                        {s.to}
                      </a>
                    ) : (
                      s.to
                    )}{" "}
                    · value 0 OKB
                  </p>
                  <p className={`pstep__sim pstep__sim--${s.sim.status}`}>
                    {s.sim.status === "ok" ? `Simulated OK at block ${Number(s.sim.block).toLocaleString("en-US")}${s.sim.gas ? `, ~${Number(s.sim.gas).toLocaleString("en-US")} gas` : ""}` : `Simulation failed: ${s.sim.error}`}
                  </p>
                  <details className="pstep__data">
                    <summary>Calldata</summary>
                    <code>{s.calldata}</code>
                  </details>
                </div>
              </div>
              {r?.hash && (
                <p className="pstep__tx mono">
                  {r.state === "pending" ? "Waiting for confirmation · " : r.state === "confirmed" ? "Confirmed · " : ""}
                  <a className="inline-link" href={explorerTx(r.hash)} target="_blank" rel="noreferrer">
                    {r.hash.slice(0, 18)}…
                  </a>
                </p>
              )}
              {r?.note && (
                <p className="tx__msg tx__msg--err" role="alert">
                  {r.note}
                </p>
              )}
            </li>
          );
        })}
      </ol>

      <div className="plan__risks">
        <p className="label">Risks</p>
        <ul>
          {plan.risks.map((x) => (
            <li key={x}>{x}</li>
          ))}
        </ul>
      </div>

      <details className="plan__checks">
        <summary>Verified before planning ({plan.checks.length}) and in this browser</summary>
        <ul>
          {plan.checks.map((c) => (
            <li key={c}>{c}</li>
          ))}
          <li>Action, token, address and amount match the plan; calldata re-encoded and compared; no OKB value; a revoke must be exactly zero.</li>
          <li>Each step is simulated again from your wallet at the latest block right before your wallet opens.</li>
        </ul>
      </details>

      {problems.length > 0 && (
        <ul className="plan__problems" role="alert">
          {problems.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      )}

      {!allDone && (
        <div className="plan__act">
          {block === "wrong_chain" ? (
            <button className="btn btn--block" disabled={switching} onClick={() => switchChain({ chainId: plan.chainId })}>
              {switching ? "Switching network" : `Switch wallet to ${plan.network}`}
            </button>
          ) : block ? (
            <p className="hint">{block}</p>
          ) : current ? (
            <>
              {!started && (
                <label className="plan__ok">
                  <input type="checkbox" checked={reviewed} onChange={(e) => setReviewed(e.target.checked)} />
                  <span>I reviewed the amounts, network, contract addresses and risks. I approve signing this in my wallet.</span>
                </label>
              )}
              <button
                className="btn btn--primary btn--block"
                disabled={!reviewed || cur?.state === "checking" || cur?.state === "signing" || cur?.state === "pending"}
                onClick={() => sign(current)}
              >
                {cur?.state === "checking" && <span className="spinner" aria-hidden />}
                {cur?.state === "checking"
                  ? "Simulating at latest block"
                  : cur?.state === "signing"
                    ? "Confirm in your wallet"
                    : cur?.state === "pending"
                      ? "Waiting for confirmation"
                      : cur?.state === "failed"
                        ? `Retry step ${current.index} of ${plan.steps.length}`
                        : `Sign step ${current.index} of ${plan.steps.length} in wallet`}
              </button>
            </>
          ) : null}
        </div>
      )}
      {allDone && <p className="plan__donemsg">{plan.action === "deposit" ? <>Confirmed on-chain. <Link className="inline-link" href="/app/credits">Finish in Credits</Link> to add it to your balance.</> : "Confirmed on-chain. The approval is now zero."}</p>}
    </section>
  );
}

export function RejectionCard({ reason, code, action }: { reason: string; code: string; action: string }) {
  return (
    <section className="plan plan--rej" role="note">
      <p className="plan__kind">{action === "unsupported" ? "Not supported" : `${action[0].toUpperCase()}${action.slice(1)} not prepared`}</p>
      <p className="plan__sum">{reason}</p>
      <p className="mono muted" style={{ fontSize: 11.5, margin: 0 }}>
        guardrail: {code}
      </p>
    </section>
  );
}
