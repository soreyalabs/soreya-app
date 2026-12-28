"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useId, useState, type CSSProperties, type ReactNode } from "react";
import { parseUnits } from "viem";
import { api, useMyCredits } from "@/hooks/useCredits";
import type { GpuType } from "@/lib/compute";
import { fmtCredit, friendlyError } from "@/lib/format";
import { CHECKED, DISK_HOUR, PAUSED_HOUR, templateById, TEMPLATES, type Template } from "@/lib/templates";
import { CreditLine, NeedsAccount } from "./Credits";
import { GpuMarket } from "./GpuMarket";
import { useTick } from "./MarketFilm";

type Status = "requested" | "starting" | "running" | "pausing" | "paused" | "stopping" | "stopped" | "failed";
type Web = { label: string; url: string; user: string | null; key: string };
export type Machine = {
  id: string; gpu: string; cloud: string; rate: string; idleRate: string; minutes: number; pausedMinutes: number; status: Status; template: string; volumeGb: number; reason: string | null;
  cost: string | null; run: number; idle: number; spent: string | null; at: string; ssh: { host?: string; port?: number; username?: string; command?: string } | null; web: Web[];
  tunnels: { label: string; port: number; user: string | null; key: string }[]; metrics: { gpu: number | null; vram: number | null; cpu: number | null; ram: number | null } | null; requestedAt: string; closedAt: string | null;
};
type State = { open: boolean; blocks: string[]; limits: { minMinutes: number; maxMinutes: number; maxRate: string; pausedMinutes: number; perAccount: number; tested: string[]; markupBps: number }; rentals: Machine[] | null; cap: { daily: string | null; used: string } | null };
const OPEN: Status[] = ["requested", "starting", "running", "pausing", "paused", "stopping"];
const SAY: Record<Status, string> = { requested: "Asking the provider", starting: "Starting", running: "Running", pausing: "Pausing", paused: "Paused", stopping: "Deleting", stopped: "Ended", failed: "Didn't start" };
const span = (s: number) => (s < 90 ? `${Math.max(0, Math.floor(s))} s` : s < 5400 ? `${Math.floor(s / 60)} min` : `${Math.floor(s / 3600)} h ${Math.floor((s % 3600) / 60)} min`);
const mins = (m: number) => (m < 60 ? `${m} minutes` : `${m / 60} ${m === 60 ? "hour" : "hours"}`);
const money = (v: bigint) => fmtCredit((v / 100n) * 100n);

export function useRentals() {
  // Nothing here can change while renting is closed and no machine is on, so it isn't asked for again.
  return useQuery<State>({ queryKey: ["rentals"], queryFn: () => api<State>("/api/compute/rentals"), refetchInterval: (q) => (q.state.data?.rentals?.some((r) => OPEN.includes(r.status)) ? 6_000 : !q.state.data || q.state.data.open ? 30_000 : false), retry: 1 });
}
const useRefresh = () => {
  const qc = useQueryClient();
  return () => {
    qc.invalidateQueries({ queryKey: ["rentals"] });
    qc.invalidateQueries({ queryKey: ["credits"] });
  };
};

function Copy({ text, children }: { text: string; children?: ReactNode }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className="cl__copy"
      onClick={() =>
        navigator.clipboard.writeText(text).then(
          () => {
            setDone(true);
            setTimeout(() => setDone(false), 1500);
          },
          () => {},
        )
      }
    >
      {done ? "Copied" : (children ?? "Copy")}
    </button>
  );
}

// ── instances ──

export function Instances() {
  const { data, isError } = useRentals();
  if (isError && !data) return <p className="plain">Your machines didn&apos;t load. Check your connection and try again.</p>;
  if (!data?.rentals) return null;
  const open = data.rentals.filter((r) => OPEN.includes(r.status)), past = data.rentals.filter((r) => !OPEN.includes(r.status));
  if (data.rentals.length === 0) return null;
  return (
    <section aria-labelledby="cl-h">
      <h2 id="cl-h">Your machines</h2>
      {open.length === 0 ? <p className="plain">None running.</p> : <ul className="cl">{open.map((r) => <Instance key={r.id} r={r} />)}</ul>}
      {past.length > 0 && (
        <details className="cform__more">
          <summary>Earlier machines</summary>
          <ul className="cl__past">
            {past.map((r) => (
              <li key={r.id}>
                <b>{r.gpu}</b>
                <span>{templateById(r.template)?.name}</span>
                <span>{r.status === "failed" ? SAY.failed : span(r.run)}</span>
                <span className="num">{r.cost ? `${fmtCredit(r.cost)} USDC` : ""}</span>
                <em>{r.reason}</em>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

function Bar({ name, v }: { name: string; v: number | null }) {
  return (
    <div className="cl__bar">
      <dt>{name}</dt>
      <dd>{v === null ? "No reading" : `${v}%`}</dd>
      <i aria-hidden style={{ "--p": (v ?? 0) / 100 } as CSSProperties} />
    </div>
  );
}

function Instance({ r }: { r: Machine }) {
  const refresh = useRefresh();
  const now = useTick(1000);
  const [busy, setBusy] = useState("");
  const [sure, setSure] = useState(false);
  const [msg, setMsg] = useState("");
  const [shown, setShown] = useState(false);
  const t = templateById(r.template);
  // Between readings the clock keeps counting from the server's own figure.
  const since = now ? Math.max(0, Math.min(30, (now - new Date(r.at).getTime()) / 1000)) : 0;
  const run = r.run + (r.status === "running" ? since : 0), left = r.minutes * 60 - run;
  const idle = r.idle + (r.status === "paused" || r.status === "pausing" ? since : 0);
  const spent = (BigInt(r.rate) * BigInt(Math.floor(run)) + BigInt(r.idleRate) * BigInt(Math.floor(idle))) / 3600n;
  const act = async (action: string) => {
    setBusy(action);
    setMsg("");
    try {
      await api("/api/compute/rentals", { action, id: r.id });
    } catch (e) {
      setMsg(friendlyError(e));
    } finally {
      setBusy("");
      setSure(false);
      refresh();
    }
  };
  const ssh = r.ssh?.command;
  return (
    <li className="cl__m">
      <header>
        <b>{r.gpu}</b>
        <span>{t?.name}</span>
        <em className={r.status === "running" ? "mint" : r.status === "paused" ? "is-warn" : ""}>{SAY[r.status]}</em>
      </header>
      <dl className="nums">
        <div>
          <dt>Spent so far, USDC</dt>
          <dd>{money(spent)}</dd>
        </div>
        <div>
          <dt>GPU time</dt>
          <dd>{span(run)}</dd>
        </div>
        <div>
          <dt>{r.status === "paused" ? "Deleted in" : "Session left"}</dt>
          <dd>{r.status === "paused" ? span(r.pausedMinutes * 60 - idle) : span(Math.max(0, left))}</dd>
        </div>
      </dl>
      {r.status === "running" && left < 600 && <p className="cl__warn">Save your work. The machine and its disk are deleted when the session ends.</p>}
      {r.reason && <p className="cl__warn">{r.reason}</p>}
      {r.metrics && (
        <dl className="cl__bars" aria-label="Live readings">
          <Bar name="GPU" v={r.metrics.gpu} />
          <Bar name="GPU memory" v={r.metrics.vram} />
          <Bar name="Processor" v={r.metrics.cpu} />
          <Bar name="Memory" v={r.metrics.ram} />
        </dl>
      )}
      {r.status === "running" && (
        <div className="cl__conn">
          <p>
            <span>SSH</span>
            {ssh ? (
              <>
                <code>{ssh}</code>
                <Copy text={ssh} />
              </>
            ) : (
              <em>Waiting for an address</em>
            )}
          </p>
          {r.web.map((a) => (
            <p key={a.label}>
              <span>{a.label}</span>
              <a href={a.url} target="_blank" rel="noreferrer noopener">
                Open
              </a>
              <code>{shown ? a.key : "••••••••••••"}</code>
              <button type="button" className="cl__copy" onClick={() => setShown(!shown)}>
                {shown ? "Hide" : "Show"}
              </button>
              <Copy text={a.key}>{a.user ? "Copy password" : "Copy token"}</Copy>
            </p>
          ))}
          {ssh &&
            r.tunnels.map((a) => (
              <p key={a.label}>
                <span>{a.label}</span>
                <code>{`${ssh} -L ${a.port}:localhost:${a.port}`}</code>
                <Copy text={`${ssh} -L ${a.port}:localhost:${a.port}`} />
                <Copy text={a.key}>Copy password</Copy>
              </p>
            ))}
          {r.tunnels.length > 0 && <p className="mk__note">Run that, then open localhost:{r.tunnels[0].port} in your browser. Any user name works with the password.</p>}
          {t && <p className="mk__note">{t.where}</p>}
        </div>
      )}
      <div className="cl__acts">
        {r.status === "running" && (
          <button className="btn btn--sm" disabled={!!busy} onClick={() => act("pause")}>
            {busy === "pause" ? "Pausing" : "Pause"}
          </button>
        )}
        {r.status === "paused" && (
          <button className="btn btn--sm btn--primary" disabled={!!busy} onClick={() => act("resume")}>
            {busy === "resume" ? "Resuming" : "Resume"}
          </button>
        )}
        {!sure ? (
          <button className="btn btn--sm btn--danger" disabled={!!busy || r.status === "stopping"} onClick={() => setSure(true)}>
            {r.status === "stopping" ? "Deleting" : "Delete"}
          </button>
        ) : (
          <>
            <button className="btn btn--sm btn--danger" disabled={!!busy} onClick={() => act("stop")}>
              {busy === "stop" ? "Deleting" : "Delete machine and disk"}
            </button>
            <button className="btn btn--sm btn--ghost" onClick={() => setSure(false)}>
              Keep it
            </button>
          </>
        )}
      </div>
      <p className="mk__note">
        {fmtCredit(r.rate)} USDC an hour running, {fmtCredit(r.idleRate)} paused. {r.status === "running" ? "Pausing ends GPU billing and keeps the disk. The same GPU may be taken when you resume." : r.status === "paused" ? "Only the disk is billed." : ""}
      </p>
      <p className="cform__msg is-err" role="status">
        {msg}
      </p>
    </li>
  );
}

// ── launch ──

const KEY = "soreya.cloud.sshkey";

export function Launch() {
  const { data } = useRentals();
  const [tid, setTid] = useState(TEMPLATES[0].id);
  const t = templateById(tid)!;
  const cap = Number(data?.limits.maxRate ?? 3_000_000) / 1e6;
  return (
    <>
      <section aria-labelledby="cl-t">
        <h2 id="cl-t">What to run</h2>
        <Templates value={tid} onPick={setTid} tested={data?.limits.tested} />
      </section>
      <section aria-labelledby="cl-g">
        <h2 id="cl-g">Which GPU</h2>
        <GpuMarket min={t.minVram} estimate={false} first={(g) => g.now !== null && Math.max(g.secure ?? 0, g.community ?? 0) < cap} action={(g) => <Configure key={`${g.id}${t.id}`} gpu={g} t={t} state={data} />} />
      </section>
    </>
  );
}

/** The same list on the website and in the app. With `onPick` it is a choice, without it a description. */
export function Templates({ value, onPick, tested }: { value?: string; onPick?: (id: string) => void; tested?: string[] }) {
  const id = useId();
  const [seen, setSeen] = useState(value ?? TEMPLATES[0].id);
  const cur = value ?? seen;
  const t = templateById(cur)!;
  return (
    <div className="tp">
      <div className="tp__list" role="radiogroup" aria-label="Template">
        {TEMPLATES.map((x) => (
          <label key={x.id} className={x.id === cur ? "on" : ""}>
            <input type="radio" name={id} checked={x.id === cur} onChange={() => (onPick ?? setSeen)(x.id)} />
            <b>{x.name}</b>
            <span>{x.use}</span>
          </label>
        ))}
      </div>
      <dl className="tp__facts" aria-live="polite">
        <div>
          <dt>Included</dt>
          <dd>{t.has.join(", ")}</dd>
        </div>
        {t.setup && (
          <div>
            <dt>Installs at start</dt>
            <dd>
              {t.setup.what}. Takes {t.setup.minutes} on top of starting.
            </dd>
          </div>
        )}
        <div>
          <dt>Not included</dt>
          <dd>{t.not}</dd>
        </div>
        <div>
          <dt>Needs</dt>
          <dd>
            {t.minVram} GB of GPU memory or more, and a {t.volume.min} GB disk
          </dd>
        </div>
        <div>
          <dt>Image</dt>
          <dd>
            <span className="mono">{t.image}</span>, {t.imageGb} GB, read from its registry on {CHECKED}
          </dd>
        </div>
        <div>
          <dt>Real machine test</dt>
          <dd className={tested?.includes(t.id) ? "mint" : "is-warn"}>{tested === undefined ? "Checking" : tested.includes(t.id) ? "Passed" : "Not done yet, so it can't be started"}</dd>
        </div>
      </dl>
    </div>
  );
}

function Configure({ gpu, t, state }: { gpu: GpuType; t: Template; state?: State }) {
  const id = useId();
  const refresh = useRefresh();
  const { me } = useMyCredits();
  const [cloud, setCloud] = useState<"SECURE" | "COMMUNITY">(gpu.secure !== null ? "SECURE" : "COMMUNITY");
  const [minutes, setMinutes] = useState(60);
  const [gb, setGb] = useState(t.volume.def);
  const [web, setWeb] = useState(false);
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  useEffect(() => {
    try {
      setKey(localStorage.getItem(KEY) ?? "");
    } catch {}
  }, []);
  const price = cloud === "SECURE" ? gpu.secure : gpu.community;
  const lim = state?.limits;
  const mk = (v: bigint) => (v * (10_000n + BigInt(lim?.markupBps ?? 0)) + 9_999n) / 10_000n;
  const rate = price === null ? null : mk(BigInt(Math.ceil(price * 1e6 - 1e-6)) + DISK_HOUR * BigInt(t.diskGb + gb));
  const idle = mk(PAUSED_HOUR * BigInt(gb));
  const most = rate === null ? null : (rate * BigInt(minutes)) / 60n, paused = (idle * BigInt(lim?.pausedMinutes ?? 240)) / 60n;
  const steps = [30, 60, 120, 240, 480, 720, 1440].filter((m) => !lim || (m >= lim.minMinutes && m <= lim.maxMinutes));
  const cur = lim && rate !== null && rate > BigInt(lim.maxRate);
  const untested = lim && !lim.tested.includes(t.id);
  const small = gpu.memoryGb < t.minVram;
  const why = !state ? "Checking" : !state.open ? "Renting isn't open" : untested ? "Template not tested yet" : small ? `Needs ${t.minVram} GB` : price === null ? "Not offered on that cloud" : cur ? `Over the ${fmtCredit(lim.maxRate)} USDC an hour cap` : "";
  const go = async () => {
    if (rate === null) return;
    setBusy(true);
    setMsg("");
    try {
      await api("/api/compute/rentals", { action: "start", id: crypto.randomUUID(), gpuId: gpu.id, cloud, minutes, template: t.id, volumeGb: gb, web, sshKey: key, quote: rate.toString() });
      try {
        localStorage.setItem(KEY, key.trim());
      } catch {}
    } catch (e) {
      setMsg(friendlyError(e));
    } finally {
      setBusy(false);
      refresh();
    }
  };
  return (
    <div className="cform">
      <div className="mk__floors" role="radiogroup" aria-label="Cloud">
        {(["SECURE", "COMMUNITY"] as const).map((c) => (
          <label key={c} className={cloud === c ? "on" : ""}>
            <input type="radio" name={`${id}-c`} checked={cloud === c} disabled={(c === "SECURE" ? gpu.secure : gpu.community) === null} onChange={() => setCloud(c)} />
            {c === "SECURE" ? "Secure cloud" : "Community cloud"}
          </label>
        ))}
      </div>
      <label htmlFor={`${id}-m`}>Longest session</label>
      <select id={`${id}-m`} className="cform__sel" value={minutes} onChange={(e) => setMinutes(Number(e.target.value))}>
        {steps.map((m) => (
          <option key={m} value={m}>
            {mins(m)}
          </option>
        ))}
      </select>
      <label htmlFor={`${id}-d`}>Disk that survives a pause: {gb} GB</label>
      <input id={`${id}-d`} className="range" type="range" min={t.volume.min} max={t.volume.max} step={10} value={gb} onChange={(e) => setGb(Number(e.target.value))} style={{ "--v": `${((gb - t.volume.min) / (t.volume.max - t.volume.min)) * 100}%` } as CSSProperties} />
      <label className="cl__check">
        <input type="checkbox" checked={web} onChange={(e) => setWeb(e.target.checked)} />
        <span>
          Open {t.web.map((a) => a.label).join(" and ")} on the web
          <em>Anyone can reach the address, so it has a long random log-in. Leave it off to use SSH only.</em>
        </span>
      </label>
      <dl className="cl__sum">
        <div>
          <dt>GPU and disks, an hour</dt>
          <dd>{rate === null ? "Not offered" : money(rate)}</dd>
        </div>
        <div>
          <dt>{mins(minutes)} at most</dt>
          <dd>{most === null ? "" : money(most)}</dd>
        </div>
        <div>
          <dt>Pausing, up to {mins(lim?.pausedMinutes ?? 240)}</dt>
          <dd>{money(paused)}</dd>
        </div>
        <div className="is-total">
          <dt>Reserved now, USDC</dt>
          <dd>{most === null ? "" : money(most + paused)}</dd>
        </div>
      </dl>
      <p className="mk__note">You pay for the seconds used, never more than the reservation. The rest comes back when the machine is deleted.</p>
      {state && !state.open ? (
        <button className="btn" disabled>
          Renting isn&apos;t open
        </button>
      ) : (
        <NeedsAccount why="Renting draws on your Compute Credits.">
          <label htmlFor={`${id}-k`}>Your SSH public key</label>
          <textarea id={`${id}-k`} rows={3} className="mono cform__key" value={key} onChange={(e) => setKey(e.target.value)} placeholder="ssh-ed25519 AAAA…" spellCheck={false} autoComplete="off" />
          <button className="btn btn--primary" disabled={busy || !key.trim() || !!why} onClick={go}>
            {busy ? "Asking the provider" : why || "Start machine"}
          </button>
          <p className="cform__msg is-err" role="status">
            {msg}
          </p>
          {me && <CreditLine />}
        </NeedsAccount>
      )}
    </div>
  );
}

// ── the user's own limit ──

export function SpendingLimit() {
  const id = useId();
  const refresh = useRefresh();
  const { data } = useRentals();
  const { me } = useMyCredits();
  const [v, setV] = useState("");
  const [msg, setMsg] = useState("");
  if (!me || !data?.cap) return null;
  const { daily, used } = data.cap;
  const save = async (next: string | null) => {
    setMsg("");
    try {
      await api("/api/compute/rentals", { action: "cap", daily: next });
      setV("");
    } catch (e) {
      setMsg(friendlyError(e));
    } finally {
      refresh();
    }
  };
  return (
    <section aria-labelledby="cl-l">
      <h2 id="cl-l">Your daily limit</h2>
      <div className="v2cols">
        <p className="plain">
          {daily ? `${fmtCredit(daily)} USDC a day for GPUs.` : "No limit set."} {fmtCredit(used)} USDC is used or reserved today, counted in UTC. A machine that would pass your limit won&apos;t start.
        </p>
        <form
          className="cform"
          onSubmit={(e) => {
            e.preventDefault();
            const s = v.trim();
            if (!/^\d{1,7}(\.\d{1,6})?$/.test(s) || Number(s) <= 0) return setMsg("Enter an amount in USDC.");
            save(parseUnits(s, 6).toString());
          }}
        >
          <label htmlFor={id}>Most to spend in a day, USDC</label>
          <div className="cform__row">
            <input id={id} inputMode="decimal" autoComplete="off" value={v} onChange={(e) => setV(e.target.value)} placeholder={daily ? fmtCredit(daily) : "10"} />
            <button className="btn btn--sm" disabled={!v.trim()}>
              Set limit
            </button>
          </div>
          {daily && (
            <button type="button" className="cl__copy" onClick={() => save(null)}>
              Remove the limit
            </button>
          )}
          <p className="cform__msg is-err" role="status">
            {msg}
          </p>
        </form>
      </div>
    </section>
  );
}
