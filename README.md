# Keldrin Watchdog — no act without proof

A financial watchdog / no-act-without-proof agent for tokenized stocks on Base,
built for [keldrin builder campaign 01](https://usekeldrin.co/build)
(closes 4 Jan 2027 23:59 UTC; $230 across 3 winners, cash USDC on Base + Bankr
LLM credits). Campaign ideas combined: **#01 No-act-without-proof agents**,
**#02 Proof-carrying positions** (exportable evidence bundle), and
**#07 Financial watchdogs** (supervise other agents, flag with evidence).

## The problem
Agents that touch tokenized stocks act on prices and identities they never
verified: a stale NAV, a DEX pool far from NAV, a closed market, or a dividend
about to adjust the multiplier can each make an automated action wrong.
Keldrin publishes the verified facts with proof; the watchdog turns them into a
hard gate.

## What it does
Before any agent acts on a tokenized stock, the watchdog calls keldrin's
Asset Check (`/v1/assets/{contract}/check`), market context
(`/market-context`), and corporate actions (`/corporate-actions`) — every call
tagged `x-keldrin-client: vajra-keldrin-watchdog`.

- Verdict is **`PROOF_OK`** only when keldrin status is `all_checks_passed`
  with at least one check and zero `fail` / `review` / `unknown` checks.
- Otherwise **`PAUSE_AND_EXPLAIN`**: every flag is listed with its reason code
  and raw evidence (NAV round, market session, SEC filing, …).
- **Unknown never means fine.** Missing data stays `unknown` and pauses.
- Multi-asset watchlist (NVDAc, AAPLc, MSFTc, TSLAc, AMZNc — contracts
  verified against keldrin `/v1/assets`, `market_context` capable).
- **Evidence export**: one JSON bundle (`keldrin-watchdog/evidence@1`) with
  verdicts, flags, NAV + round, staleness, DEX-vs-NAV, next corporate action,
  and observation time — attach it to any downstream decision and re-check it
  later.
- CLI exit code `1` when any asset pauses, so other agents/CI can gate on it.
- **Facts only — not trading advice, never "safe to trade", no wallet, no
  execution.**

## Screenshot (demo)
The static demo (`demo/index.html`) shows: a watchlist chip selector
(NVDAc/AAPLc/MSFTc preselected), a **Run watchdog** button, and one card per
asset with a large ✅ PROOF OK / ⏸ PAUSE AND EXPLAIN verdict, status, checks
passed count, official NAV and round, staleness, DEX-vs-NAV %, next corporate
action, observation time, and each flag's evidence in an amber callout. An
**Export evidence JSON** button downloads the bundle. Dark theme, responsive
grid, works from any static host.

## Architecture
```
            ┌──────────────────── keldrin API (free, no key) ───────────────────┐
            │  /v1/assets/{contract}/check            identity/issuance/NAV/... │
agent ────► │  /v1/assets/{contract}/market-context   NAV, staleness, session   │ ──► judge()
            │  /v1/assets/{contract}/corporate-actions dividends/splits + SEC   │      │
            └────────────────────────────────────────────────────────────────────┘      ▼
   every call: x-keldrin-client: vajra-keldrin-watchdog              PROOF_OK │ PAUSE_AND_EXPLAIN
                                                                               + evidence bundle JSON
```
- `watchdog.mjs` — CLI + library. Pure `judge()` decision function,
  `summarize()`, `evidenceBundle()`, `resolveTokens()`, sequential modest
  calls (3 per asset).
- `demo/index.html` — zero-build static demo, same verdict logic in browser.
- `test/watchdog.test.mjs` — offline unit tests (no network).

## Run
```bash
node watchdog.mjs                          # NVDAc default
node watchdog.mjs AAPLc MSFTc              # by symbol
node watchdog.mjs --watchlist              # all 5 assets
node watchdog.mjs --watchlist --export evidence.json
node watchdog.mjs 0xb20000000000000000000078ee7ce2fE4908108C   # by contract
node --test                                # offline unit tests
```
Demo: open `demo/index.html` or serve the folder with any static host.

## Live verification (modest, tagged)
Live run 29 Dec 2026 (pre-market): NVDAc → `PAUSE_AND_EXPLAIN`,
`review_required`, flag `market_session/market_closed` (next open 14:30 UTC),
official NAV 142.42288695, NAV round 36893488147419106092, staleness
`expected_closed`, no upcoming corporate action reported. Correct behaviour:
the watchdog refuses to bless action while the market is closed. Call counts
are deliberately small (3 per asset per run); no inflated usage.

## Integration quality
- Official REST API only, free, no key; contract addresses, not symbols,
  for API calls.
- Evidence is passed through verbatim, never invented or summarised away.
- Fail-closed everywhere: HTTP errors exit non-zero, unknown checks pause,
  empty check lists pause.

## Submission gates (not done yet)
Join campaign form, live hosting for the demo, public repo, submit form by
4 Jan 2027 23:59 UTC. Payout address privately only if winner. Nothing has
been submitted yet.
