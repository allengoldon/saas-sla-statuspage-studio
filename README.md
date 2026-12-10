# DevPulse SaaS SLA & Statuspage Studio

**100% Client-Side, Zero-Upload SRE SLA Error-Budget Calculator, MTTR/MTBF & Blameless Postmortem Generator, and Statuspage/Slack/PagerDuty Webhook JSON Validator**

Live Suite: [`https://allengoldon.github.io/saas-sla-statuspage-studio/`](https://allengoldon.github.io/saas-sla-statuspage-studio/)

## Included Tools

1. **SLA Error-Budget & Burn-Rate Calculator (`99.0%–99.999%`)** — Computes daily, weekly, monthly (`28d`/`30d`/`30.4375d`), quarterly (`90d`/`91.3125d`), and annual (`365d`/`365.25d`) downtime allowances, remaining budget, current burn rate, Google SRE multi-window burn-rate thresholds (`14.4x`, `6x`, `3x`, `1x`), and exports CSV/Markdown.
2. **Incident Timeline -> MTTR/MTBF & Blameless Postmortem Generator** — Parses timestamped incident logs or JSON event arrays into TTD, MTTA, TTM, MTTR, MTBF, SLA impact, and a structured `POSTMORTEM.md` deliverable.
3. **Statuspage v2 / Slack / PagerDuty Webhook JSON Validator** — Validates Statuspage v2 summary/incident JSON, Slack Incoming Webhook Block Kit payloads, and PagerDuty Events v2/v3 payloads while detecting hardcoded Slack webhook URLs, literal PagerDuty `routing_key` values, Bearer tokens, and plaintext `http://` links.

## Security & Architecture

- **Strict CSP:** `default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; manifest-src 'self'; connect-src 'none'; base-uri 'self'; form-action 'self'`
- **Zero External CDNs / Zero Trackers:** Pure local CSS + vanilla JavaScript with `createElement`/`textContent` bindings only (zero `innerHTML`, zero `eval`, zero outbound network calls).
- **Relative Path Portability:** Works seamlessly at root domains and GitHub Pages subpaths (`/saas-sla-statuspage-studio/`).

## Build & Test

```bash
python3 -B scripts/build_site.py
python3 -B -m unittest discover -s tests -v
```
