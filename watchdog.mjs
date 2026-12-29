#!/usr/bin/env node
// Keldrin Watchdog — no-act-without-proof agent for tokenized stocks on Base.
// Facts only, never trading advice, never "safe to trade". No wallet, no execution.
import { writeFile } from "node:fs/promises";
export const CLIENT = "vajra-keldrin-watchdog";
const BASE = process.env.KELDRIN_BASE || "https://usekeldrin.co";
// Verified against GET /v1/assets (capabilities.market_context = true).
export const WATCHLIST = [
  { symbol: "NVDAc", name: "NVIDIA Corporation", contract: "0xb20000000000000000000078ee7ce2fE4908108C" },
  { symbol: "AAPLc", name: "Apple Inc.", contract: "0xb200000000000000000000C2e324d24d7eEcd1fb" },
  { symbol: "MSFTc", name: "Microsoft Corporation", contract: "0xB200000000000000000000Ab99cFa739E253872B" },
  { symbol: "TSLAc", name: "Tesla Inc.", contract: "0xb2000000000000000000001e800a7f5189430cD0" },
  { symbol: "AMZNc", name: "Amazon.com Inc.", contract: "0xb200000000000000000000d9192b6B456483C2E8" },
];
export const DEFAULT_TOKENS = [WATCHLIST[0]];
export async function keldrin(path, fetchFn = fetch) {
  const r = await fetchFn(`${BASE}${path}`, { headers: { "x-keldrin-client": CLIENT, accept: "application/json" } });
  if (!r.ok) throw new Error(`keldrin ${path} HTTP ${r.status}`);
  return r.json();
}
const FLAG_RESULTS = ["fail", "review", "unknown"];
// Pure decision: evidence -> verdict. Unknown never means fine.
export function judge(check) {
  const checks = check?.checks || check?.data?.checks || [];
  const status = check?.status || check?.data?.status || "unknown";
  const flags = checks.filter(c => FLAG_RESULTS.includes(c.result))
    .map(c => ({ name: c.name || c.id || "unnamed_check", result: c.result, code: c.code ?? null, evidence: c.evidence ?? null }));
  const passed = checks.filter(c => c.result === "pass").length;
  const act = status === "all_checks_passed" && flags.length === 0 && checks.length > 0;
  return { verdict: act ? "PROOF_OK" : "PAUSE_AND_EXPLAIN", status,
    checks_total: checks.length, checks_passed: passed, flags,
    note: act ? "All documented checks passed at observation time. This is not trading advice."
              : "Do not act without resolving or explicitly accepting each flag with its evidence. Unknown is not fine." };
}
export function nextAction(actions) {
  const a = actions?.data?.upcoming?.[0] || actions?.upcoming?.[0] || null;
  if (!a) return "none_upcoming_reported";
  return { type: a.event_type ?? "unknown", expected: a.expected_adjustment_date ?? null,
    status: a.status ?? "unknown", sec_filing_url: a.sec_filing_url || null };
}
export function summarize(token, check, ctx, actions, observedAt = new Date().toISOString()) {
  const t = typeof token === "string" ? { symbol: token, name: null, contract: token } : token;
  const j = judge(check); const d = ctx?.data || ctx || {};
  return { symbol: t.symbol, name: t.name ?? null, contract: t.contract,
    verdict: j.verdict, status: j.status, checks: `${j.checks_passed}/${j.checks_total} passed`,
    flags: j.flags, nav: d.nav?.nav ?? "unknown", nav_round: d.nav?.round_id ?? "unknown",
    staleness: d.staleness?.state ?? "unknown",
    dex_vs_nav_pct: d.dex_vs_nav_pct ?? d.gap_pct ?? "unknown",
    next_corporate_action: nextAction(actions), note: j.note, observed_at: observedAt };
}
// Portable, re-checkable evidence bundle for one watchdog run.
export function evidenceBundle(results, observedAt = new Date().toISOString()) {
  return { schema: "keldrin-watchdog/evidence@1", client: CLIENT,
    source: "https://usekeldrin.co", observed_at: observedAt,
    disclaimer: "Facts with evidence from keldrin. Not trading advice; PROOF_OK means documented checks passed at observation time, never that a trade is safe.",
    summary: { assets: results.length,
      proof_ok: results.filter(r => r.verdict === "PROOF_OK").length,
      pause_and_explain: results.filter(r => r.verdict !== "PROOF_OK").length },
    results };
}
export async function checkToken(token, fetchFn = fetch) {
  const id = token.contract;
  const [check, ctx, actions] = await Promise.all([
    keldrin(`/v1/assets/${id}/check`, fetchFn),
    keldrin(`/v1/assets/${id}/market-context`, fetchFn),
    keldrin(`/v1/assets/${id}/corporate-actions`, fetchFn)]);
  return summarize(token, check.data || check, ctx, actions);
}
export function resolveTokens(args) {
  if (args.includes("--watchlist")) return WATCHLIST;
  const wanted = args.filter(a => !a.startsWith("--"));
  if (!wanted.length) return DEFAULT_TOKENS;
  return wanted.map(w => WATCHLIST.find(t => t.symbol.toLowerCase() === w.toLowerCase())
    || { symbol: w, name: null, contract: w });
}
async function main() {
  const args = process.argv.slice(2);
  const results = [];
  for (const t of resolveTokens(args)) results.push(await checkToken(t)); // sequential: modest rate
  const bundle = evidenceBundle(results);
  const i = args.indexOf("--export");
  if (i >= 0 && args[i + 1]) {
    await writeFile(args[i + 1], JSON.stringify(bundle, null, 2) + "\n");
    console.error(`evidence bundle written to ${args[i + 1]}`);
  }
  console.log(JSON.stringify(bundle, null, 2));
  if (bundle.summary.pause_and_explain > 0) process.exitCode = 1; // gate other agents/CI
}
if (import.meta.url === `file://${process.argv[1]}`)
  main().catch(e => { console.error(e.message); process.exit(2); });
