import "server-only";
import { randomBytes } from "node:crypto";
import { TEMPLATES } from "@/lib/templates";
import { RENT } from "./rentals";
import { catalogPath, probe, type CatalogGpu, type Pod } from "./runpod";

/**
 * Operator check of the provider key. Every request is a read, except two that name a machine which does not exist, to see
 * whether the key may change machines. Nothing here can create, start or bill anything. No address, email, key, name or
 * secret is returned.
 */
/** `needed` false means SOREYA works without it, and for private things a refusal is the better answer. */
type Line = { check: string; ok: boolean; needed: boolean; status: number; scope?: string; note?: string };
type Raw = { id: string; secureCloud: boolean; communityCloud: boolean; securePrice: number; communityPrice: number };
const said = (status: number) => (status === 200 || status === 204 ? "allowed" : status === 401 ? "key rejected" : status === 403 ? "key lacks permission" : status === 404 ? "not found" : status === 0 ? "no answer" : `status ${status}`);

export async function providerCheck() {
  const lines: Line[] = [];
  const get = async <T>(check: string, scope: string, needed: boolean, path: string, note: (j: T) => string | { ok: boolean; note: string }): Promise<T | null> => {
    const r = await probe("GET", path);
    let ok = r.status === 200, text = said(r.status);
    if (ok)
      try {
        const n = note(r.json as T);
        if (typeof n === "string") text = n;
        else {
          ok = n.ok;
          text = n.note;
        }
      } catch {
        ok = false;
        text = "unexpected shape";
      }
    lines.push({ check, ok, needed, status: r.status, scope, note: !needed && r.status === 403 ? "refused, which is fine" : text });
    return ok ? (r.json as T) : null;
  };

  const anonymous = await probe("GET", "/v2/pods?limit=1", false);
  lines.push({ check: "the API refuses requests without the key", needed: true, ok: anonymous.status === 401, status: anonymous.status, note: said(anonymous.status) });
  await get<{ id: string; email: string | null }>("account", "account:read", false, "/v2/account", (j) => ({ ok: typeof j.id === "string" && j.id.length > 0, note: "recognised" }));
  const limits = await get<{ spendRate: { limit: number | null; current: number } }>("account limits", "account:read", false, "/v2/account/limits", (j) => `hourly spend limit ${j.spendRate.limit ?? "none"} USD, now ${j.spendRate.current} USD`);
  const money = await get<{ balanceAmount: number; billingMode: string }>("balance", "billing:read", true, "/v2/billing/balance", (j) => ({ ok: Number.isFinite(j.balanceAmount), note: `${j.balanceAmount.toFixed(2)} USD, ${j.billingMode}` }));
  await get<{ records?: unknown[]; metadata?: unknown }>("machine billing history", "billing:read", false, "/v2/billing/pods?lastN=1", (j) => `readable, ${j.records?.length ?? 0} records today`);
  const secrets = await get<{ secrets: unknown[] }>("account secrets", "secrets:read", false, "/v2/account/secrets", (j) => ({ ok: true, note: `${j.secrets.length} stored` }));
  const sshKeys = await get<{ keys: unknown[] }>("account SSH keys", "authentication:read", false, "/v2/account/ssh-keys", (j) => ({ ok: true, note: `${j.keys.length} registered` }));
  const pods = await get<{ pods: Pod[] }>("machines", "pods:read", true, "/v2/pods?limit=1000", (j) => ({ ok: Array.isArray(j.pods), note: `${j.pods.length} in the account, ${j.pods.filter((p) => p.name.startsWith(RENT.prefix)).length} of SOREYA's, ${j.pods.filter((p) => p.status === "RUNNING").length} running` }));
  const volumes = await get<{ networkVolumes?: unknown[] }>("network volumes", "volumes:read", false, "/v2/network-volumes?limit=10", (j) => `${(Object.values(j).find(Array.isArray) as unknown[] | undefined)?.length ?? 0} in the account`);
  await get<{ templates: unknown[] }>("own templates", "templates:read", false, "/v2/templates?limit=10", (j) => `${j.templates?.length ?? 0} in the account`);
  await get<{ dataCenters: unknown[] }>("data centres", "catalog:read", false, "/v2/catalog/datacenters", (j) => ({ ok: j.dataCenters.length > 0, note: `${j.dataCenters.length} listed` }));

  const cat = await get<{ gpus: (CatalogGpu & { cudaVersions?: { version?: string }[] })[] }>("GPU catalogue, Secure cloud stock", "catalog:read", true, catalogPath("SECURE"), (j) => ({ ok: j.gpus.length > 0, note: `${j.gpus.length} types, ${j.gpus.filter((g) => g.availability && g.availability !== "NONE").length} with stock` }));
  const com = await get<{ gpus: CatalogGpu[] }>("GPU catalogue, Community cloud stock", "catalog:read", true, catalogPath("COMMUNITY"), (j) => ({ ok: j.gpus.length > 0, note: `${j.gpus.length} types, ${j.gpus.filter((g) => g.availability && g.availability !== "NONE").length} with stock` }));
  const gpus = cat?.gpus ?? [];
  if (gpus.length) {
    const bad = gpus.filter((g) => typeof g.id !== "string" || !Number.isInteger(g.memory) || typeof g.secure !== "boolean" || typeof g.community !== "boolean" || typeof g.price !== "object");
    lines.push({ check: "catalogue has the fields SOREYA relies on", needed: true, ok: bad.length === 0, status: 200, note: bad.length ? `${bad.length} malformed` : "all present" });
    const odd = gpus.filter((g) => (g.secure && !((g.price.secure ?? 0) > 0)) || (g.community && !((g.price.community ?? 0) > 0)));
    lines.push({ check: "every offered cloud has a price above zero", needed: true, ok: odd.length === 0, status: 200, note: odd.length ? odd.map((g) => g.name).slice(0, 6).join(", ") : "yes" });
    const levels = [...new Set([...gpus, ...(com?.gpus ?? [])].map((g) => g.availability ?? "absent"))];
    lines.push({ check: "stock levels are ones SOREYA understands", needed: true, ok: levels.every((l) => ["NONE", "LOW", "MEDIUM", "HIGH"].includes(l)), status: 200, note: levels.join(", ") });
  }

  // The site shows the public catalogue; the server charges from this one. They should agree.
  let prices: { compared: number; differ: { name: string; cloud: string; shown: number; account: number }[]; missing: number } | null = null;
  try {
    const r = await fetch("https://api.runpod.io/graphql", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ query: "query{gpuTypes{id secureCloud communityCloud securePrice communityPrice}}" }), signal: AbortSignal.timeout(10_000), cache: "no-store" });
    const pub = new Map(((await r.json()) as { data: { gpuTypes: Raw[] } }).data.gpuTypes.map((g) => [g.id, g]));
    prices = { compared: 0, differ: [], missing: 0 };
    for (const g of gpus) {
      const p = pub.get(g.id);
      if (!p) {
        prices.missing++;
        continue;
      }
      for (const [cloud, on, a, b] of [["SECURE", g.secure && p.secureCloud, g.price.secure, p.securePrice], ["COMMUNITY", g.community && p.communityCloud, g.price.community, p.communityPrice]] as const)
        if (on && typeof a === "number" && typeof b === "number") {
          prices.compared++;
          if (Math.abs(a - b) > 0.0051) prices.differ.push({ name: g.name, cloud, shown: b, account: a });
        }
    }
    lines.push({ check: "account prices match the prices the site shows", needed: true, ok: prices.compared > 0 && prices.differ.length === 0, status: r.status, note: `${prices.compared} compared, ${prices.differ.length} differ, ${prices.missing} not in the public list` });
  } catch {
    lines.push({ check: "account prices match the prices the site shows", needed: true, ok: false, status: 0, note: "public list didn't answer" });
  }

  // Runpod's own catalogue: which of our images it publishes templates for.
  const official: { image?: string; name?: string }[] = [];
  for (const source of ["official", "verified"]) {
    const t = await get<{ templates: { image?: string; name?: string }[] }>(`${source} template catalogue`, "catalog:read", false, `/v2/catalog/templates?source=${source}&limit=1000`, (j) => ({ ok: Array.isArray(j.templates), note: `${j.templates.length} templates` }));
    official.push(...(t?.templates ?? []));
  }
  const repo = (i?: string) => i?.split(":")[0];
  // Stock on hosts whose driver can run each template's image, per cloud.
  const floors = [...new Set(TEMPLATES.map((t) => t.cuda))];
  const stock = new Map<string, CatalogGpu[]>();
  for (const f of floors)
    for (const cloud of ["SECURE", "COMMUNITY"] as const) {
      const j = await get<{ gpus: CatalogGpu[] }>(`${cloud === "SECURE" ? "Secure" : "Community"} stock with driver ${f} or newer`, "catalog:read", true, catalogPath(cloud, f), (x) => ({ ok: x.gpus.length > 0, note: `${x.gpus.filter((g) => g.availability && g.availability !== "NONE").length} types with stock` }));
      stock.set(`${cloud} ${f}`, j?.gpus ?? []);
    }
  const fits = (t: (typeof TEMPLATES)[number], cloud: "SECURE" | "COMMUNITY") => {
    const on = (g: CatalogGpu) => (cloud === "SECURE" ? (g.secure ? g.price.secure : null) : g.community ? g.price.community : null) ?? 0;
    const f = (stock.get(`${cloud} ${t.cuda}`) ?? []).filter((g) => g.memory >= t.minVram && on(g) > 0 && g.availability && g.availability !== "NONE").sort((a, b) => on(a) - on(b));
    return f.length ? `${f.length} types, from ${f[0].name} at ${on(f[0])} USD/h` : "none";
  };
  const templates = TEMPLATES.map((t) => ({
    id: t.id,
    image: t.image,
    inCatalogue: official.some((o) => o.image === t.image) ? "same image" : official.some((o) => repo(o.image) === repo(t.image)) ? "same repository, other tag" : "not listed",
    gpusOffered: gpus.filter((g) => g.memory >= t.minVram && (g.secure || g.community)).length,
    secureNow: fits(t, "SECURE"),
    communityNow: fits(t, "COMMUNITY"),
  }));

  // May the key change machines? Asked about one that doesn't exist: 404 means yes, 403 means no.
  const ghost = `zz${randomBytes(9).toString("hex")}`;
  if (pods && !pods.pods.some((p) => p.id === ghost)) {
    for (const [check, method, path, body] of [["may delete machines", "DELETE", `/v2/pods/${ghost}`, undefined], ["may pause machines", "POST", `/v2/pods/${ghost}/action`, { action: "stop" }]] as const) {
      const r = await probe(method, path, true, body);
      lines.push({ check, needed: true, scope: "pods:write", ok: r.status === 404, status: r.status, note: r.status === 404 ? "yes, the made-up machine was simply not found" : said(r.status) });
    }
    // Control: something the key should not hold. A 403 here shows scope is checked before the lookup, so a 404 above means permission.
    const ctl = await probe("DELETE", `/v2/templates/${ghost}`);
    lines.push({ check: "scope is checked before anything is looked up", needed: false, ok: ctl.status === 403, status: ctl.status, note: ctl.status === 403 ? "yes, so a not-found above means permission" : "the key also holds templates:write, which SOREYA doesn't need" });
  }

  const cautions: string[] = [];
  if ((secrets?.secrets.length ?? 0) > 0) cautions.push("The account holds secrets. Use an account that holds nothing but SOREYA machines.");
  if ((sshKeys?.keys.length ?? 0) > 0) cautions.push("The account has registered SSH keys. Runpod's SSH proxy may accept them on any machine in the account.");
  if (pods && pods.pods.some((p) => !p.name.startsWith(RENT.prefix))) cautions.push("The account has machines that aren't SOREYA's.");
  if (volumes && (Object.values(volumes).find(Array.isArray) as unknown[] | undefined)?.length) cautions.push("The account has network volumes.");
  if (money && BigInt(Math.floor(money.balanceAmount * 1e6)) < RENT.minBalance()) cautions.push("The balance is below what SOREYA requires before any rental.");
  if (limits && limits.spendRate.limit === null) cautions.push("The account has no hourly spend limit.");
  const missing = [...new Set(lines.filter((l) => l.needed && !l.ok && l.status === 403 && l.scope).map((l) => l.scope!))];
  return { at: new Date().toISOString(), key: !!pods, missingScopes: missing, surplus: lines.filter((l) => !l.needed && l.ok && /secrets|SSH keys|volumes|own templates/.test(l.check)).map((l) => l.check), passed: lines.filter((l) => l.ok).length, of: lines.length, neededPassed: lines.filter((l) => l.needed && l.ok).length, needed: lines.filter((l) => l.needed).length, lines, priceDifferences: prices?.differ.slice(0, 20) ?? [], templates, cautions, notTested: ["creating a machine", "resuming a machine", "prices charged on a real machine"] };
}
