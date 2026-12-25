#!/usr/bin/env python3
"""Zero-dependency static site generator for DevPulse SaaS SLA & Statuspage Studio."""

from __future__ import annotations

import hashlib
import html
import json
import os
import shutil
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

PROJECT_ROOT = Path(__file__).resolve().parents[1]

SYNC_ROOT_FILES = (
    ".nojekyll",
    "index.html",
    "404.html",
    "sitemap.xml",
    "robots.txt",
    "llms.txt",
    "_headers",
    "manifest.webmanifest",
    "build-manifest.json",
)
SYNC_ROOT_DIRS = (
    "assets",
    "tools",
    "privacy",
    "about",
    "contact",
)


def rel_prefix(depth: int) -> str:
    return "./" if depth == 0 else "../" * depth


def rel_target(from_parts: list[str], to_parts: list[str]) -> str:
    from_dir = "/".join(from_parts) if from_parts else "."
    to_dir = "/".join(to_parts) if to_parts else "."
    rel = os.path.relpath(to_dir, from_dir)
    if rel == ".":
        return "./"
    return rel.rstrip("/") + "/"


def canonical_for(base_url: str, parts: list[str]) -> str:
    clean = base_url.rstrip("/")
    if not parts:
        return f"{clean}/"
    return f"{clean}/{'/'.join(parts)}/"


def write_text(path: Path, content: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(content, encoding="utf-8")


def render_workbench_html(default_tab: str = "budget") -> str:
    return f"""  <section id="sreWorkbench" class="card" data-default-tab="{html.escape(default_tab)}" aria-label="Interactive SLA Error-Budget Calculator, MTTR Postmortem Generator, and Statuspage Webhook Validator">
    <div class="mode-tabs" role="tablist" aria-label="SRE Studio Modules">
      <button id="modeTabBudget" class="btn active" type="button">1. SLA Error-Budget Calculator (99.0%–99.999%)</button>
      <button id="modeTabPostmortem" class="btn" type="button">2. MTTR/MTBF &amp; Postmortem Generator</button>
      <button id="modeTabValidator" class="btn" type="button">3. Statuspage / Slack / PagerDuty Validator</button>
    </div>

    <!-- Panel 1: SLA Error-Budget Calculator -->
    <div id="panelBudget">
      <div class="toolbar-row">
        <div class="btn-group" role="group" aria-label="SLA Tier Presets">
          <span class="muted-small">SLA Presets:</span>
          <button id="slaPreset990" class="btn btn-sm" type="button">99.0%</button>
          <button id="slaPreset995" class="btn btn-sm" type="button">99.5%</button>
          <button id="slaPreset999" class="btn btn-sm" type="button">99.9%</button>
          <button id="slaPreset9995" class="btn btn-sm" type="button">99.95%</button>
          <button id="slaPreset9999" class="btn btn-sm" type="button">99.99%</button>
          <button id="slaPreset99995" class="btn btn-sm" type="button">99.995%</button>
          <button id="slaPreset99999" class="btn btn-sm" type="button">99.999%</button>
        </div>
        <button id="slaRunBtn" class="btn btn-primary btn-sm" type="button">Recalculate Error Budget</button>
      </div>

      <div id="budgetErrorAlert" class="error-alert hidden" role="alert"></div>

      <div class="directive-grid">
        <div class="field-group">
          <label for="slaTargetInput">Target SLA / SLO Availability (%)</label>
          <input id="slaTargetInput" class="text-input mono" type="number" min="90" max="99.9999" step="0.001" value="99.95">
        </div>
        <div class="field-group">
          <label for="slaWindowSelect">Budget Evaluation Window</label>
          <select id="slaWindowSelect" class="select-input">
            <option value="monthly_30d" selected>Monthly (30d Billing)</option>
            <option value="monthly_avg">Monthly Average (30.4375d)</option>
            <option value="quarterly_90d">Quarterly (90d)</option>
            <option value="quarterly_avg">Quarterly Average (91.3125d)</option>
            <option value="annual_365d">Annual (365d)</option>
            <option value="annual_365_25d">Annual Leap Avg (365.25d)</option>
            <option value="weekly">Weekly (7d)</option>
            <option value="daily">Daily (24h)</option>
          </select>
        </div>
        <div class="field-group">
          <label for="slaConsumedInput">Consumed Downtime in Window (minutes)</label>
          <input id="slaConsumedInput" class="text-input mono" type="number" min="0" step="0.5" value="8">
        </div>
        <div class="field-group">
          <label for="slaElapsedDaysInput">Elapsed Days in Window (for burn rate)</label>
          <input id="slaElapsedDaysInput" class="text-input mono" type="number" min="0.1" step="0.5" value="15">
        </div>
      </div>

      <div class="kpi-grid">
        <div class="kpi-box">
          <div class="kpi-label">Allowed Downtime Budget</div>
          <div id="budgetAllowanceValue" class="kpi-value kpi-accent">21m 36s</div>
          <div id="budgetAllowanceSub" class="kpi-sub">21.60m in Monthly (30d Billing)</div>
        </div>
        <div class="kpi-box">
          <div class="kpi-label">Remaining Error Budget</div>
          <div id="budgetRemainingValue" class="kpi-value kpi-success">13m 36s</div>
          <div id="budgetRemainingSub" class="kpi-sub">63.0% remaining</div>
        </div>
        <div class="kpi-box">
          <div class="kpi-label">Current Burn Rate</div>
          <div id="budgetBurnRateValue" class="kpi-value kpi-info">0.74x</div>
          <div id="budgetBurnRateSub" class="kpi-sub">Projected end: 16.0m</div>
        </div>
        <div class="kpi-box">
          <div class="kpi-label">Budget Status</div>
          <div id="budgetStatusValue" class="kpi-value kpi-success">HEALTHY</div>
          <div id="budgetStatusSub" class="kpi-sub">Achieved SLA: 99.9815%</div>
        </div>
      </div>

      <div class="workbench-grid">
        <div>
          <h2 class="pane-title">Multi-Window Downtime Allowances</h2>
          <div class="table-wrap mt-xs">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Window</th>
                  <th>Formatted</th>
                  <th>Minutes</th>
                  <th>Seconds</th>
                </tr>
              </thead>
              <tbody id="budgetWindowsBody"></tbody>
            </table>
          </div>
          <h2 class="pane-title mt-md">SRE Multi-Window Burn-Rate Thresholds</h2>
          <div class="table-wrap mt-xs">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Alert Policy</th>
                  <th>Lookback</th>
                  <th>Burn / Budget</th>
                  <th>Trigger Downtime</th>
                </tr>
              </thead>
              <tbody id="burnAlertsBody"></tbody>
            </table>
          </div>
        </div>

        <div class="editor-pane">
          <div class="editor-header">
            <span class="editor-label">SLA Error-Budget Export</span>
            <div class="btn-group">
              <button id="budgetCopyBtn" class="btn btn-sm" type="button">Copy Export</button>
              <button id="budgetDownloadBtn" class="btn btn-primary btn-sm" type="button">Download File</button>
            </div>
          </div>
          <div class="btn-group" role="tablist" aria-label="Budget Export Format">
            <button id="budgetModeCsvBtn" class="btn btn-sm active" type="button">CSV Budget Sheet</button>
            <button id="budgetModeMdBtn" class="btn btn-sm" type="button">Markdown SLA Brief</button>
          </div>
          <textarea id="budgetOutputArea" class="code-textarea output-area" readonly spellcheck="false" aria-label="SLA Error-Budget CSV or Markdown Export"></textarea>

          <h2 class="pane-title mt-sm">Standard Nines Reference (99.0%–99.999%)</h2>
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th>SLA</th>
                  <th>Daily</th>
                  <th>Monthly (30d)</th>
                  <th>Quarterly (90d)</th>
                  <th>Annual (365d)</th>
                </tr>
              </thead>
              <tbody id="slaMatrixBody"></tbody>
            </table>
          </div>
        </div>
      </div>
    </div>

    <!-- Panel 2: Incident Timeline -> MTTR/MTBF & Blameless Postmortem -->
    <div id="panelPostmortem" class="hidden">
      <div class="toolbar-row">
        <div class="btn-group" role="group" aria-label="Preloaded Incident Timelines">
          <span class="muted-small">Starter Incidents:</span>
          <button id="incPresetAiBtn" class="btn btn-sm" type="button">AI Gateway 429</button>
          <button id="incPresetEdgeBtn" class="btn btn-sm" type="button">Edge TLS Timeout</button>
          <button id="incPresetDbBtn" class="btn btn-sm" type="button">Postgres Replica Lag</button>
          <button id="incPresetWebhookBtn" class="btn btn-sm" type="button">Webhook OOM Loop</button>
        </div>
        <div class="btn-group">
          <label class="file-label">Load .json/.txt <input id="incFileInput" type="file" accept=".json,.txt,.log"></label>
          <button id="incSyncToBudgetBtn" class="btn btn-sm" type="button">Sync Downtime → SLA Budget</button>
          <button id="incRunBtn" class="btn btn-primary btn-sm" type="button">Generate Postmortem</button>
        </div>
      </div>

      <div id="incErrorAlert" class="error-alert hidden" role="alert"></div>

      <div class="kpi-grid">
        <div class="kpi-box">
          <div class="kpi-label">MTTR (Start → Resolve)</div>
          <div id="pmMttrValue" class="kpi-value kpi-accent">27m</div>
          <div id="pmMttrSub" class="kpi-sub">TTM: 12.5m · From detect: 23.5m</div>
        </div>
        <div class="kpi-box">
          <div class="kpi-label">TTD / MTTA</div>
          <div id="pmTtdMttaValue" class="kpi-value kpi-info">3.5m / 1.5m</div>
          <div id="pmTtdMttaSub" class="kpi-sub">Detect / Acknowledge</div>
        </div>
        <div class="kpi-box">
          <div class="kpi-label">MTBF (Window Interval)</div>
          <div id="pmMtbfValue" class="kpi-value kpi-accent">359.8h</div>
          <div id="pmMtbfSub" class="kpi-sub">2 incident(s) over 30d</div>
        </div>
        <div class="kpi-box">
          <div class="kpi-label">Window Error-Budget Burn</div>
          <div id="pmBudgetImpactValue" class="kpi-value kpi-danger">125.0%</div>
          <div id="pmBudgetImpactSub" class="kpi-sub">27m of 21.6m budget</div>
        </div>
      </div>

      <div class="directive-grid">
        <div class="field-group">
          <label for="incTitleInput">Incident Title</label>
          <input id="incTitleInput" class="text-input full" type="text" value="">
        </div>
        <div class="field-group">
          <label for="incServiceInput">Impacted Service / Component</label>
          <input id="incServiceInput" class="text-input mono full" type="text" value="">
        </div>
        <div class="field-group">
          <label for="incSeveritySelect">Severity</label>
          <select id="incSeveritySelect" class="select-input">
            <option value="SEV-1">SEV-1 (Critical Outage)</option>
            <option value="SEV-2">SEV-2 (Major Degradation)</option>
            <option value="SEV-3">SEV-3 (Minor / Partial)</option>
          </select>
        </div>
        <div class="field-group">
          <label for="incOwnerTeamInput">Owning Team</label>
          <input id="incOwnerTeamInput" class="text-input full" type="text" value="Platform SRE">
        </div>
        <div class="field-group">
          <label for="incSlaTargetInput">Target SLA (%)</label>
          <input id="incSlaTargetInput" class="text-input mono" type="number" step="0.001" value="99.95">
        </div>
        <div class="field-group">
          <label for="incWindowDaysInput">MTBF Window (days) &amp; Prior Incidents</label>
          <div class="btn-group">
            <input id="incWindowDaysInput" class="text-input mono" type="number" min="1" step="1" value="30" aria-label="Window Days">
            <input id="incPriorCountInput" class="text-input mono" type="number" min="0" step="1" value="1" aria-label="Prior Incidents Count">
          </div>
        </div>
        <div class="field-group">
          <label for="incImpactInput">Customer Impact Summary</label>
          <input id="incImpactInput" class="text-input full" type="text" value="">
        </div>
        <div class="field-group">
          <label for="incRootCauseInput">Primary Technical Trigger</label>
          <input id="incRootCauseInput" class="text-input full" type="text" value="">
        </div>
      </div>

      <div class="workbench-grid">
        <div class="editor-pane">
          <label class="editor-label" for="incTimelineInput">Incident Timeline (<code>ISO-8601 | PHASE | Actor | Summary</code> or JSON Array)</label>
          <textarea id="incTimelineInput" class="code-textarea" spellcheck="false" placeholder="2026-12-09T14:02:00Z | START | Monitor | Outage started..."></textarea>
        </div>
        <div class="editor-pane">
          <div class="editor-header">
            <span class="editor-label">Blameless Postmortem Deliverable (<code>POSTMORTEM.md</code>)</span>
            <div class="btn-group">
              <button id="pmCopyBtn" class="btn btn-sm" type="button">Copy Markdown</button>
              <button id="pmDownloadBtn" class="btn btn-primary btn-sm" type="button">Download POSTMORTEM.md</button>
            </div>
          </div>
          <textarea id="pmOutputArea" class="code-textarea output-area" readonly spellcheck="false" aria-label="Generated Blameless Postmortem Markdown"></textarea>
        </div>
      </div>
    </div>

    <!-- Panel 3: Statuspage / Slack / PagerDuty Webhook JSON Validator -->
    <div id="panelValidator" class="hidden">
      <div class="toolbar-row">
        <div class="btn-group" role="group" aria-label="Webhook Payload Presets">
          <span class="muted-small">Payload Presets:</span>
          <button id="whPresetStatuspageBtn" class="btn btn-sm" type="button">Statuspage v2</button>
          <button id="whPresetSlackBtn" class="btn btn-sm" type="button">Slack Block Kit</button>
          <button id="whPresetPagerdutyBtn" class="btn btn-sm" type="button">PagerDuty Events v2</button>
          <button id="whPresetLeakyBtn" class="btn btn-sm" type="button">Leaky Unhardened</button>
        </div>
        <div class="btn-group">
          <select id="whFormatSelect" class="select-input" aria-label="Webhook Schema Format">
            <option value="auto" selected>Auto-Detect Format</option>
            <option value="statuspage_v2">Statuspage v2 JSON</option>
            <option value="slack_webhook">Slack Webhook / Block Kit</option>
            <option value="pagerduty_v2">PagerDuty Events API v2</option>
            <option value="pagerduty_v3">PagerDuty V3 Webhook</option>
          </select>
          <label class="file-label">Load .json <input id="whFileInput" type="file" accept=".json,application/json"></label>
          <button id="whClearBtn" class="btn btn-sm" type="button">Clear</button>
          <button id="whSendToPmBtn" class="btn btn-sm" type="button">Send → Postmortem</button>
          <button id="whRunBtn" class="btn btn-primary btn-sm" type="button">Validate Webhook JSON</button>
        </div>
      </div>

      <div id="whErrorAlert" class="error-alert hidden" role="alert"></div>

      <div class="kpi-grid">
        <div class="kpi-box">
          <div class="kpi-label">Webhook Grade</div>
          <div class="mt-xs"><span id="whGradeBadge" class="grade-badge grade-A">A+</span></div>
        </div>
        <div class="kpi-box">
          <div class="kpi-label">Validation Score</div>
          <div id="whScoreValue" class="kpi-value kpi-info">100 / 100</div>
          <div class="kpi-sub">70 schema · 30 secret hygiene</div>
        </div>
        <div class="kpi-box">
          <div class="kpi-label">Detected Schema</div>
          <div id="whFormatValue" class="kpi-value kpi-accent">statuspage_v2</div>
          <div class="kpi-sub">Statuspage / Slack / PagerDuty</div>
        </div>
        <div class="kpi-box">
          <div class="kpi-label">Errors &amp; Secret Leaks</div>
          <div id="whCriticalValue" class="kpi-value kpi-success">0</div>
          <div class="kpi-sub">Warnings: <span id="whWarnValue">0</span></div>
        </div>
      </div>

      <div class="workbench-grid">
        <div class="editor-pane">
          <label class="editor-label" for="whJsonInput">Paste Statuspage v2, Slack Block Kit, or PagerDuty Webhook JSON</label>
          <textarea id="whJsonInput" class="code-textarea" spellcheck="false" placeholder="Paste Statuspage /api/v2/summary.json, Slack Block Kit, or PagerDuty JSON..."></textarea>
        </div>
        <div class="editor-pane">
          <div class="editor-header">
            <span class="editor-label">Hardened JSON &amp; Audit Deliverable</span>
            <div class="btn-group">
              <button id="whCopyBtn" class="btn btn-sm" type="button">Copy Output</button>
              <button id="whDownloadBtn" class="btn btn-primary btn-sm" type="button">Download File</button>
            </div>
          </div>
          <div class="btn-group" role="tablist" aria-label="Webhook Deliverable Format">
            <button id="whOutputModeHardenedBtn" class="btn btn-sm active" type="button">Sanitized JSON</button>
            <button id="whOutputModeReportBtn" class="btn btn-sm" type="button">Markdown Audit Report</button>
          </div>
          <textarea id="whOutputArea" class="code-textarea output-area" readonly spellcheck="false" aria-label="Sanitized Webhook JSON or Markdown Audit Report"></textarea>
        </div>
      </div>

      <div class="mt-md">
        <h2 class="pane-title">Schema, Timestamp &amp; Secret Hygiene Diagnostics</h2>
        <div id="whFindingsList" class="findings-list"></div>
      </div>
    </div>
  </section>"""


def render_result_compare_strip() -> str:
    return """  <aside class="dp-compare-strip" aria-label="Free Browser SRE Studio vs Commercial FinOps, SLA and OpsGuard Packs">
    <div class="dp-compare-head">
      <span class="dp-compare-kicker">Free Browser SRE Studio vs. Automated SLA, FinOps &amp; Incident Control Packs</span>
      <span class="dp-compare-anchor">One-time purchase · Zero recurring SaaS · All-Access Bundle $99 Solo / $149 Agency</span>
    </div>
    <div class="dp-compare-grid">
      <div class="dp-compare-col">
        <h3>Free Browser Studio ($0 · Right Here)</h3>
        <p>Single-service 99.0%–99.999% SLA error-budget math, MTTR/MTBF <code>POSTMORTEM.md</code> export, and Statuspage/Slack/PagerDuty JSON validation locally (<code>connect-src 'none'</code>).</p>
      </div>
      <div class="dp-compare-col dp-compare-col-pro">
        <h3>AI FinOps &amp; SLA Pack ($39 / $79) · OpsGuard ($29/$49/$79) · DevSecOps ($29 / $59)</h3>
        <p>Automated multi-vendor Statuspage v2 SLA scoring CLI, anti-flap uptime/SSL alerting workflows, printable white-label CFO SLA/FinOps PDF dossiers, and CI budget/SLA gates.</p>
      </div>
    </div>
    <div class="dp-compare-actions">
      <a class="dp-compare-btn dp-compare-btn-primary" href="https://allengoldon.github.io/previews/ai-finops-cfo-sla-dossier.html" target="_blank" rel="noopener noreferrer">Preview Printable SLA &amp; FinOps Dossier</a>
      <a class="dp-compare-btn" href="https://havsoul.gumroad.com/l/ai-finops-provider-sla-control-pack" target="_blank" rel="sponsored noopener noreferrer">AI FinOps &amp; SLA Pack ($39 / $79)</a>
      <a class="dp-compare-btn" href="https://havsoul.gumroad.com/l/opsguard-automation-pack" target="_blank" rel="sponsored noopener noreferrer">OpsGuard ($29 / $49 / $79)</a>
      <a class="dp-compare-btn" href="https://havsoul.gumroad.com/l/devsecops-evidence-pack" target="_blank" rel="sponsored noopener noreferrer">DevSecOps Pack ($29 / $59)</a>
      <a class="dp-compare-btn" href="https://havsoul.gumroad.com/l/devpulse-all-access-bundle" target="_blank" rel="sponsored noopener noreferrer">All-Access Bundle ($99 / $149)</a>
    </div>
    <div class="dp-compare-guides">
      <strong>Interactive Sandboxes &amp; SRE / FinOps Playbooks:</strong>
      <a href="https://allengoldon.github.io/guides/llm-api-pricing-finops-prompt-caching-cfo-guide.html" target="_blank" rel="noopener noreferrer">LLM FinOps &amp; Caching CFO Guide</a> ·
      <a href="https://allengoldon.github.io/guides/openapi-breaking-change-ci-pr-gate-guide.html" target="_blank" rel="noopener noreferrer">OpenAPI Breaking-Change CI Gate Guide</a> ·
      <a href="https://allengoldon.github.io/demos/devsecops-dockerfile-kev-sandbox.html" target="_blank" rel="noopener noreferrer">Dockerfile &amp; CISA KEV SLA Sandbox</a> ·
      <a href="https://allengoldon.github.io/demos/local-csv-invoice-auditor-sandbox.html" target="_blank" rel="noopener noreferrer">CSV Invoice Auditor Sandbox</a> ·
      <a href="https://allengoldon.github.io/guides/index.html" target="_blank" rel="noopener noreferrer">All 8 Playbooks →</a>
    </div>
  </aside>"""


def render_ctas_section(products: list[dict[str, Any]]) -> str:
    cards: list[str] = []
    for item in products:
        extra = ""
        if item.get("secondary_url"):
            sec_label = item.get("secondary_label") or "Hosted MCP →"
            extra += f'<a class="btn btn-sm" href="{html.escape(item["secondary_url"])}" target="_blank" rel="{html.escape(item["rel"])}">{html.escape(sec_label)}</a>'
        if item.get("github_url"):
            extra += f'<a class="btn btn-sm" href="{html.escape(item["github_url"])}" target="_blank" rel="noopener noreferrer">GitHub Source →</a>'
        cards.append(
            f"""      <article class="cta-card">
        <div>
          <span class="pill">{html.escape(item["badge"])}</span>
          <h3>{html.escape(item["title"])}</h3>
          <p>{html.escape(item["description"])}</p>
        </div>
        <div class="btn-group">
          <a class="btn btn-primary btn-sm" href="{html.escape(item["url"])}" target="_blank" rel="{html.escape(item["rel"])}">{html.escape(item["cta_label"])}</a>
          {extra}
        </div>
      </article>"""
        )
    return (
        '  <section aria-label="Production SRE Automation Packs, Statuspage MCP and DevSecOps Tooling">\n'
        '    <h2 class="section-heading">Automate Vendor Outage Monitoring, OpsGuard Alerting &amp; DevSecOps Evidence</h2>\n'
        '    <div class="grid-3">\n'
        + "\n".join(cards)
        + "\n    </div>\n  </section>"
    )


def render_sre_reference_section() -> str:
    return """  <section class="card" aria-label="SRE Error-Budget and Incident Lifecycle Reference">
    <h2 class="pane-title">SRE Error-Budget, Multi-Window Burn Rate &amp; Incident Lifecycle Reference</h2>
    <p class="muted-small">All downtime budgets, MTTR/MTBF metrics, and webhook validations run strictly in browser memory with <code>connect-src 'none'</code>.</p>
    <div class="table-wrap mt-sm">
      <table class="data-table">
        <thead>
          <tr>
            <th>SRE Pillar</th>
            <th>Standard Formula / Schema</th>
            <th>Operational Target</th>
            <th>Automation Companion</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td><strong>Error Budget</strong></td>
            <td><code>Window Minutes &times; (1 - SLA)</code></td>
            <td>99.95% = 21.6m / 30d; 99.99% = 4.32m / 30d</td>
            <td><a href="https://github.com/allengoldon/saas-ai-statuspage-incident-radar-mcp" target="_blank" rel="noopener noreferrer">SaaS &amp; AI Statuspage MCP</a></td>
          </tr>
          <tr>
            <td><strong>Burn-Rate Alerting</strong></td>
            <td><code>14.4x (1h/5m)</code> · <code>6x (6h/30m)</code> · <code>3x (24h/2h)</code></td>
            <td>Page before consuming &gt;2%–5% monthly budget</td>
            <td><a href="https://havsoul.gumroad.com/l/opsguard-automation-pack" target="_blank" rel="sponsored noopener noreferrer">OpsGuard Automation Pack ($29/$49/$79)</a></td>
          </tr>
          <tr>
            <td><strong>MTTR &amp; MTBF</strong></td>
            <td><code>MTTR = Resolve - Start</code> · <code>MTBF = Uptime / Incidents</code></td>
            <td>Zero-blame <code>POSTMORTEM.md</code> within 24h</td>
            <td><a href="https://havsoul.gumroad.com/l/devsecops-evidence-pack" target="_blank" rel="sponsored noopener noreferrer">DevSecOps Evidence Pack ($29/$59)</a></td>
          </tr>
          <tr>
            <td><strong>Upstream Change Radar</strong></td>
            <td>Statuspage v2 + OpenAPI Breaking Diff</td>
            <td>Catch breaking API changes before SEV-1 outage</td>
            <td><a href="https://apify.com/devpulse_labs/api-changelog-breaking-monitor" target="_blank" rel="sponsored noopener noreferrer">API Changelog Monitor (Apify)</a></td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>"""


def render_sister_sites_section(sisters: list[dict[str, Any]]) -> str:
    cards: list[str] = []
    for site in sisters:
        cards.append(
            f"""      <article class="card">
        <span class="pill">Zero-Upload Suite</span>
        <h3>{html.escape(site["name"])}</h3>
        <p>{html.escape(site["summary"])}</p>
        <a class="btn btn-sm" href="{html.escape(site["url"])}" target="_blank" rel="noopener noreferrer">Open Suite →</a>
      </article>"""
        )
    return (
        '  <section aria-label="DevPulse Zero-Upload Web Suites">\n'
        '    <h2 class="section-heading">Sister Zero-Upload Developer &amp; Reliability Suites by DevPulse Labs</h2>\n'
        '    <div class="grid-3">\n'
        + "\n".join(cards)
        + "\n    </div>\n  </section>"
    )


def render_shell(
    *,
    cfg: dict[str, Any],
    current_parts: list[str],
    body_attr: str,
    title: str,
    description: str,
    canonical_url: str,
    json_ld_blocks: list[dict[str, Any]],
    body_html: str,
) -> str:
    site = cfg["site"]
    depth = len(current_parts)
    root_rel = rel_prefix(depth)

    home_href = rel_target(current_parts, [])
    budget_href = rel_target(current_parts, ["tools", "sla-error-budget-calculator"])
    pm_href = rel_target(current_parts, ["tools", "mttr-postmortem-generator"])
    val_href = rel_target(current_parts, ["tools", "statuspage-webhook-validator"])
    about_href = rel_target(current_parts, ["about"])
    privacy_href = rel_target(current_parts, ["privacy"])
    contact_href = rel_target(current_parts, ["contact"])

    def active_cls(target: list[str]) -> str:
        return ' class="active"' if current_parts == target else ""

    ld_tags = "\n".join(
        f'  <script type="application/ld+json">{json.dumps(block, ensure_ascii=False)}</script>'
        for block in json_ld_blocks
    )

    return f"""<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta http-equiv="Content-Security-Policy" content="{html.escape(site['csp'])}">
  <title>{html.escape(title)}</title>
  <meta name="description" content="{html.escape(description)}">
  <meta name="robots" content="index, follow">
  <link rel="canonical" href="{html.escape(canonical_url)}">
  <link rel="icon" type="image/svg+xml" href="{root_rel}assets/icon.svg">
  <link rel="manifest" href="{root_rel}manifest.webmanifest">
  <link rel="stylesheet" href="{root_rel}assets/styles.css">
{ld_tags}
</head>
<body data-tool-page="{html.escape(body_attr)}">
  <header class="topbar">
    <div class="container topbar-inner">
      <a href="{html.escape(home_href)}" class="brand">
        <img src="{root_rel}assets/icon.svg" alt="DevPulse SaaS SLA and Statuspage Studio icon">
        <span>{html.escape(site['short_name'])}</span>
        <span class="brand-badge">connect-src 'none'</span>
      </a>
      <nav class="nav-links" aria-label="Primary Navigation">
        <a href="{html.escape(home_href)}"{active_cls([])}>SLA Studio</a>
        <a href="{html.escape(budget_href)}"{active_cls(["tools", "sla-error-budget-calculator"])}>Error Budget</a>
        <a href="{html.escape(pm_href)}"{active_cls(["tools", "mttr-postmortem-generator"])}>MTTR &amp; Postmortem</a>
        <a href="{html.escape(val_href)}"{active_cls(["tools", "statuspage-webhook-validator"])}>Webhook Validator</a>
        <a href="{html.escape(about_href)}"{active_cls(["about"])}>About</a>
        <a href="{html.escape(privacy_href)}"{active_cls(["privacy"])}>Privacy</a>
        <a href="{html.escape(contact_href)}"{active_cls(["contact"])}>Contact</a>
        <button id="themeToggleBtn" class="btn btn-sm" type="button">Dark Theme</button>
      </nav>
    </div>
  </header>

  <main class="container">
{body_html}
    <section class="dp-wl-banner" aria-label="White-Label Deliverable Preview and Upgrade">
      <span class="dp-wl-kicker">Live Printable SRE &amp; CFO Sample</span>
      <h2 class="dp-wl-title">Automate Multi-Provider SLA Audits &amp; AI FinOps Executive Dossiers</h2>
      <p class="dp-wl-desc">Preview a real printable HTML/PDF Provider SLA &amp; LLM FinOps executive report (Cmd/Ctrl+P ready), or enforce automated CI/CD checks on every pull request.</p>
      <div class="dp-wl-actions">
        <a class="dp-wl-btn dp-wl-btn-primary" href="https://allengoldon.github.io/previews/ai-finops-cfo-sla-dossier.html" target="_blank" rel="noopener noreferrer">Preview Live SLA &amp; FinOps Dossier</a>
        <a class="dp-wl-btn" href="https://havsoul.gumroad.com/l/ai-finops-provider-sla-control-pack" target="_blank" rel="noopener noreferrer">AI FinOps &amp; SLA Control Pack ($39 / $79)</a>
        <a class="dp-wl-btn" href="https://allengoldon.github.io/guides/llm-api-pricing-finops-prompt-caching-cfo-guide.html" target="_blank" rel="noopener noreferrer">LLM FinOps &amp; Caching Playbook</a>
        <a class="dp-wl-btn" href="https://allengoldon.github.io/demos/devsecops-dockerfile-kev-sandbox.html" target="_blank" rel="noopener noreferrer">Dockerfile &amp; KEV Sandbox</a>
        <a class="dp-wl-btn" href="https://github.com/marketplace/actions/devpulse-ai-ready-pr-gate" target="_blank" rel="noopener noreferrer">GitHub Marketplace PR Gate (Free)</a>
        <a class="dp-wl-btn" href="https://allengoldon.github.io/guides/index.html" target="_blank" rel="noopener noreferrer">All 8 Playbooks</a>
        <a class="dp-wl-btn" href="https://havsoul.gumroad.com/l/devpulse-all-access-bundle" target="_blank" rel="noopener noreferrer">All-Access Bundle ($99 / $149)</a>
      </div>
    </section>
  </main>

  <footer class="footer">
    <div class="container footer-inner">
      <span>Built by <strong>{html.escape(site['author'])}</strong> · Strict CSP <code>default-src 'none'; connect-src 'none'</code> · Zero uploads, zero tracking.</span>
      <div class="btn-group">
        <a href="{html.escape(privacy_href)}">Zero-Upload Privacy</a>
        <a href="https://github.com/allengoldon/saas-ai-statuspage-incident-radar-mcp" target="_blank" rel="noopener noreferrer">Statuspage Radar MCP</a>
        <a href="https://apify.com/devpulse_labs/api-changelog-breaking-monitor" target="_blank" rel="sponsored noopener noreferrer">API Changelog Monitor</a>
        <a href="https://havsoul.gumroad.com/l/opsguard-automation-pack" target="_blank" rel="sponsored noopener noreferrer">OpsGuard ($29/$49/$79)</a>
        <a href="https://havsoul.gumroad.com/l/devsecops-evidence-pack" target="_blank" rel="sponsored noopener noreferrer">DevSecOps ($29/$59)</a>
        <a href="https://havsoul.gumroad.com/l/devpulse-all-access-bundle" target="_blank" rel="sponsored noopener noreferrer">All-Access ($99/$149)</a>
      </div>
    </div>
  </footer>

  <div id="toastMsg" class="toast hidden" role="status" aria-live="polite"></div>
  <script src="{root_rel}assets/sre-engine.js" defer></script>
  <script src="{root_rel}assets/app.js" defer></script>
</body>
</html>
"""


def build_home_body(cfg: dict[str, Any]) -> str:
    return "\n".join(
        [
            """  <section class="hero">
    <h1>SaaS SLA &amp; Statuspage Studio — Error-Budget Calculator, MTTR/MTBF Postmortem Generator &amp; Webhook Validator</h1>
    <p>Calculate exact 99.0%–99.999% monthly, quarterly, and annual downtime error budgets, convert raw incident timelines into TTD/MTTA/TTM/MTTR/MTBF metrics and blameless <code>POSTMORTEM.md</code> reports, and validate Statuspage v2, Slack Block Kit, and PagerDuty Events v2/v3 webhook JSON — 100% locally in browser memory.</p>
    <div class="privacy-banner">
      <span><strong>Zero-Upload Security Guarantee:</strong> Enforced by <code>default-src 'none'; connect-src 'none'</code>. Sensitive incident timelines, postmortems, and webhook payloads never leave your browser tab.</span>
      <div class="btn-group">
        <a class="btn btn-sm" href="https://github.com/allengoldon/saas-ai-statuspage-incident-radar-mcp" target="_blank" rel="noopener noreferrer">Statuspage Radar MCP →</a>
        <a class="btn btn-primary btn-sm" href="https://havsoul.gumroad.com/l/devpulse-all-access-bundle" target="_blank" rel="sponsored noopener noreferrer">All-Access B2B Bundle ($99/$149) →</a>
      </div>
    </div>
  </section>""",
            render_workbench_html("budget"),
            render_result_compare_strip(),
            render_ctas_section(cfg["featured_products"]),
            render_sre_reference_section(),
            render_sister_sites_section(cfg["sister_sites"]),
        ]
    )


def build_tool_page_body(cfg: dict[str, Any], tool: dict[str, Any]) -> str:
    return "\n".join(
        [
            f"""  <section class="hero">
    <h1>{html.escape(tool['h1'])}</h1>
    <p>{html.escape(tool['intro'])}</p>
  </section>""",
            render_workbench_html(tool["default_tab"]),
            render_result_compare_strip(),
            render_ctas_section(cfg["featured_products"]),
            render_sre_reference_section(),
        ]
    )


def build_info_pages(cfg: dict[str, Any]) -> dict[str, dict[str, str]]:
    site = cfg["site"]
    return {
        "about": {
            "title": f"About — {site['name']}",
            "description": "Architecture of DevPulse SaaS SLA & Statuspage Studio: client-side 99.0%-99.999% error-budget math, MTTR/MTBF postmortem generation, and Statuspage/Slack/PagerDuty webhook auditing.",
            "body": "\n".join(
                [
                    """  <section class="hero">
    <h1>About DevPulse SaaS SLA &amp; Statuspage Studio</h1>
    <p>Built by DevPulse Labs for Site Reliability Engineers, platform leads, DevSecOps auditors, and SaaS ops teams managing vendor SLAs and incident response without leaking internal outage logs.</p>
  </section>
  <section class="grid-3">
    <article class="card">
      <h2 class="pane-title">1. Precision Error-Budget Math</h2>
      <p class="muted-small">Models 99.0%–99.999% SLA allowances across daily, weekly, monthly (28d/30d/30.4375d), quarterly, and annual windows with Google SRE <code>14.4x</code>/<code>6x</code>/<code>3x</code>/<code>1x</code> burn-rate alerts.</p>
    </article>
    <article class="card">
      <h2 class="pane-title">2. Blameless Incident Postmortems</h2>
      <p class="muted-small">Parses timestamped logs or JSON event arrays into TTD, MTTA, TTM, MTTR, MTBF, and structured <code>POSTMORTEM.md</code> deliverables ready for Git or Notion.</p>
    </article>
    <article class="card">
      <h2 class="pane-title">3. Webhook Validation &amp; Live Radars</h2>
      <p class="muted-small">Audits Statuspage v2, Slack, and PagerDuty webhooks locally and pairs with <a href="https://github.com/allengoldon/saas-ai-statuspage-incident-radar-mcp" target="_blank" rel="noopener noreferrer">SaaS &amp; AI Statuspage Incident Radar MCP</a>, <a href="https://apify.com/devpulse_labs/api-changelog-breaking-monitor" target="_blank" rel="sponsored noopener noreferrer">API Changelog Monitor</a>, <a href="https://havsoul.gumroad.com/l/opsguard-automation-pack" target="_blank" rel="sponsored noopener noreferrer">OpsGuard ($29/$49/$79)</a>, and <a href="https://havsoul.gumroad.com/l/devsecops-evidence-pack" target="_blank" rel="sponsored noopener noreferrer">DevSecOps Evidence Pack ($29/$59)</a>.</p>
    </article>
  </section>""",
                    render_ctas_section(cfg["featured_products"]),
                ]
            ),
        },
        "privacy": {
            "title": f"Zero-Upload Privacy Policy — {site['name']}",
            "description": "Strict zero-upload, zero-telemetry privacy policy enforced by CSP default-src 'none' and connect-src 'none' on DevPulse SaaS SLA & Statuspage Studio.",
            "body": """  <section class="hero">
    <h1>Zero-Upload Privacy Policy</h1>
    <p>Every SLA calculation, incident timeline, postmortem markdown draft, and webhook payload stays 100% inside your browser tab.</p>
  </section>
  <section class="card">
    <h2 class="pane-title">Technical Guarantees</h2>
    <ul>
      <li><strong>Strict Content Security Policy:</strong> <code>default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; manifest-src 'self'; connect-src 'none'; base-uri 'self'; form-action 'self'</code>.</li>
      <li><strong>Zero Outbound Network Calls:</strong> Zero <code>fetch()</code>, <code>XMLHttpRequest</code>, <code>navigator.sendBeacon()</code>, or WebSocket calls exist anywhere in the codebase.</li>
      <li><strong>Zero Unsafe DOM Injection:</strong> Built exclusively with <code>document.createElement</code> and <code>textContent</code> bindings with zero <code>innerHTML</code> or <code>eval()</code>.</li>
      <li><strong>Theme-Only Local Storage:</strong> Only your Light/Dark theme preference is persisted in <code>localStorage</code>; incident data is never stored or transmitted.</li>
      <li><strong>Auditable Open Source:</strong> Inspect every line on <a href="https://github.com/allengoldon/saas-sla-statuspage-studio" target="_blank" rel="noopener noreferrer">GitHub</a>.</li>
    </ul>
  </section>""",
        },
        "contact": {
            "title": f"Contact & SRE Automation Kits — {site['name']}",
            "description": "Connect with DevPulse Labs, install the SaaS & AI Statuspage Incident Radar MCP, run API Changelog Monitor on Apify, or license AI FinOps ($39/$79), OpsGuard ($29/$49/$79), DevSecOps Evidence Pack ($29/$59), and All-Access Bundle ($99/$149).",
            "body": "\n".join(
                [
                    """  <section class="hero">
    <h1>Contact, MCP Integrations &amp; SRE Automation Packs</h1>
    <p>Pair this zero-upload browser studio with autonomous Statuspage &amp; API Changelog MCP servers and production-hardened n8n/DevSecOps kits.</p>
  </section>
  <section class="card">
    <h2 class="pane-title">Direct Channels &amp; Production Tooling</h2>
    <ul>
      <li><strong>GitHub Issues &amp; Source:</strong> <a href="https://github.com/allengoldon/saas-sla-statuspage-studio/issues" target="_blank" rel="noopener noreferrer">allengoldon/saas-sla-statuspage-studio Issues</a></li>
      <li><strong>SaaS &amp; AI Statuspage Incident Radar MCP:</strong> <a href="https://github.com/allengoldon/saas-ai-statuspage-incident-radar-mcp" target="_blank" rel="noopener noreferrer">github.com/allengoldon/saas-ai-statuspage-incident-radar-mcp</a></li>
      <li><strong>API Changelog &amp; Breaking Monitor (Apify):</strong> <a href="https://apify.com/devpulse_labs/api-changelog-breaking-monitor" target="_blank" rel="sponsored noopener noreferrer">apify.com/devpulse_labs/api-changelog-breaking-monitor</a></li>
      <li><strong>AI FinOps &amp; Provider SLA Control Pack ($39/$79):</strong> <a href="https://havsoul.gumroad.com/l/ai-finops-provider-sla-control-pack" target="_blank" rel="sponsored noopener noreferrer">havsoul.gumroad.com/l/ai-finops-provider-sla-control-pack</a></li>
      <li><strong>OpsGuard Automation Pack ($29/$49/$79):</strong> <a href="https://havsoul.gumroad.com/l/opsguard-automation-pack" target="_blank" rel="sponsored noopener noreferrer">havsoul.gumroad.com/l/opsguard-automation-pack</a></li>
      <li><strong>DevSecOps &amp; Vendor KYB Evidence Pack ($29/$59):</strong> <a href="https://havsoul.gumroad.com/l/devsecops-evidence-pack" target="_blank" rel="sponsored noopener noreferrer">havsoul.gumroad.com/l/devsecops-evidence-pack</a></li>
      <li><strong>DevPulse All-Access B2B &amp; MCP Bundle ($99/$149):</strong> <a href="https://havsoul.gumroad.com/l/devpulse-all-access-bundle" target="_blank" rel="sponsored noopener noreferrer">havsoul.gumroad.com/l/devpulse-all-access-bundle</a></li>
    </ul>
  </section>""",
                    render_ctas_section(cfg["featured_products"]),
                ]
            ),
        },
    }


def build_site(project_root: Path = PROJECT_ROOT) -> dict[str, Any]:
    cfg = json.loads((project_root / "config" / "site_config.json").read_text(encoding="utf-8"))
    site = cfg["site"]
    base_url = site["base_url"].rstrip("/")

    dist = project_root / "dist"
    if dist.exists():
        shutil.rmtree(dist)
    dist.mkdir(parents=True, exist_ok=True)

    (dist / "assets").mkdir(parents=True, exist_ok=True)
    write_text(dist / ".nojekyll", "")
    shutil.copy2(project_root / "src" / "css" / "styles.css", dist / "assets" / "styles.css")
    shutil.copy2(project_root / "src" / "js" / "sre-engine.js", dist / "assets" / "sre-engine.js")
    shutil.copy2(project_root / "src" / "js" / "app.js", dist / "assets" / "app.js")
    shutil.copy2(project_root / "src" / "assets" / "icon.svg", dist / "assets" / "icon.svg")

    headers_txt = (
        "/*\n"
        f"  Content-Security-Policy: {site['csp']}\n"
        "  X-Content-Type-Options: nosniff\n"
        "  X-Frame-Options: DENY\n"
        "  Referrer-Policy: no-referrer\n"
        "  Permissions-Policy: camera=(), microphone=(), geolocation=()\n"
    )
    write_text(dist / "_headers", headers_txt)

    manifest_obj = {
        "name": site["name"],
        "short_name": site["short_name"],
        "description": site["tagline"],
        "start_url": "./",
        "display": "standalone",
        "background_color": "#f8fafc",
        "theme_color": "#0f766e",
        "icons": [
            {
                "src": "assets/icon.svg",
                "sizes": "any",
                "type": "image/svg+xml",
                "purpose": "any",
            }
        ],
    }
    write_text(dist / "manifest.webmanifest", json.dumps(manifest_obj, indent=2) + "\n")

    sitemap_urls: list[str] = []

    home_canonical = canonical_for(base_url, [])
    home_ld = [
        {
            "@context": "https://schema.org",
            "@type": "SoftwareApplication",
            "name": site["name"],
            "url": home_canonical,
            "applicationCategory": "DeveloperApplication",
            "operatingSystem": "Any",
            "description": site["tagline"],
            "offers": {"@type": "Offer", "price": "0", "priceCurrency": "USD"},
            "publisher": {"@type": "Organization", "name": site["author"]},
        },
        {
            "@context": "https://schema.org",
            "@type": "FAQPage",
            "mainEntity": [
                {
                    "@type": "Question",
                    "name": "Are incident timelines, postmortem drafts, or PagerDuty webhook keys ever uploaded to a server?",
                    "acceptedAnswer": {
                        "@type": "Answer",
                        "text": "No. Strict Content-Security-Policy default-src 'none'; connect-src 'none' locks all SLA math, MTTR/MTBF calculations, and webhook validation strictly inside local browser memory.",
                    },
                },
                {
                    "@type": "Question",
                    "name": "How much monthly downtime does a 99.95% SLA allow over a 30-day billing window?",
                    "acceptedAnswer": {
                        "@type": "Answer",
                        "text": "A 99.95% SLA allows exactly 21 minutes and 36 seconds (21.60 minutes) of downtime per 30-day month, while 99.99% allows 4 minutes and 19.2 seconds.",
                    },
                },
            ],
        },
    ]
    write_text(
        dist / "index.html",
        render_shell(
            cfg=cfg,
            current_parts=[],
            body_attr="home",
            title=f"{site['name']} — Error-Budget, MTTR/MTBF Postmortem & Webhook Validator",
            description=site["tagline"],
            canonical_url=home_canonical,
            json_ld_blocks=home_ld,
            body_html=build_home_body(cfg),
        ),
    )
    sitemap_urls.append(home_canonical)

    for tool in cfg["tools"]:
        parts = ["tools", tool["slug"]]
        canon = canonical_for(base_url, parts)
        tool_ld = [
            {
                "@context": "https://schema.org",
                "@type": "SoftwareApplication",
                "name": tool["seo_title"],
                "url": canon,
                "applicationCategory": "DeveloperApplication",
                "operatingSystem": "Any",
                "description": tool["description"],
                "offers": {"@type": "Offer", "price": "0", "priceCurrency": "USD"},
            },
            {
                "@context": "https://schema.org",
                "@type": "FAQPage",
                "mainEntity": [
                    {
                        "@type": "Question",
                        "name": f"Does {tool['nav_label']} work completely offline with zero external trackers?",
                        "acceptedAnswer": {
                            "@type": "Answer",
                            "text": "Yes. Every calculation and JSON schema check executes locally in your browser under connect-src 'none' with zero external CDNs.",
                        },
                    },
                    {
                        "@type": "Question",
                        "name": "How can teams monitor 21+ upstream Cloud and AI Statuspages automatically?",
                        "acceptedAnswer": {
                            "@type": "Answer",
                            "text": "Connect our live SaaS & AI Statuspage Incident Radar MCP on Apify or use the AI FinOps & Provider SLA Control Pack ($39 Solo / $79 Team) for printable CFO SLA dossiers and CI gates.",
                        },
                    },
                ],
            },
        ]
        write_text(
            dist / "tools" / tool["slug"] / "index.html",
            render_shell(
                cfg=cfg,
                current_parts=parts,
                body_attr=tool["tab_id"],
                title=f"{tool['seo_title']} — {site['short_name']}",
                description=tool["description"],
                canonical_url=canon,
                json_ld_blocks=tool_ld,
                body_html=build_tool_page_body(cfg, tool),
            ),
        )
        sitemap_urls.append(canon)

    info_pages = build_info_pages(cfg)
    for slug, pdata in info_pages.items():
        parts = [slug]
        canon = canonical_for(base_url, parts)
        info_ld = [
            {
                "@context": "https://schema.org",
                "@type": "WebPage",
                "name": pdata["title"],
                "url": canon,
                "description": pdata["description"],
            }
        ]
        write_text(
            dist / slug / "index.html",
            render_shell(
                cfg=cfg,
                current_parts=parts,
                body_attr="info",
                title=pdata["title"],
                description=pdata["description"],
                canonical_url=canon,
                json_ld_blocks=info_ld,
                body_html=pdata["body"],
            ),
        )
        sitemap_urls.append(canon)

    not_found_body = """  <section class="hero">
    <h1>404 — Page Not Found</h1>
    <p>The requested SaaS SLA &amp; Statuspage Studio route does not exist. Jump back to one of our zero-upload SRE tools below.</p>
    <div class="btn-group">
      <a class="btn btn-primary" href="./">Return to SLA Studio</a>
      <a class="btn" href="tools/sla-error-budget-calculator/">SLA Error-Budget Calculator</a>
      <a class="btn" href="tools/mttr-postmortem-generator/">MTTR &amp; Postmortem Generator</a>
      <a class="btn" href="tools/statuspage-webhook-validator/">Webhook JSON Validator</a>
    </div>
  </section>"""
    write_text(
        dist / "404.html",
        render_shell(
            cfg=cfg,
            current_parts=[],
            body_attr="404",
            title=f"Page Not Found — {site['name']}",
            description="Page not found on DevPulse SaaS SLA & Statuspage Studio. Return to our zero-upload SLA error-budget calculator and incident postmortem tools.",
            canonical_url=home_canonical,
            json_ld_blocks=[],
            body_html=not_found_body,
        ),
    )

    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    sitemap_entries = "\n".join(
        f"  <url><loc>{html.escape(u)}</loc><lastmod>{today}</lastmod></url>" for u in sitemap_urls
    )
    write_text(
        dist / "sitemap.xml",
        '<?xml version="1.0" encoding="UTF-8"?>\n'
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
        f"{sitemap_entries}\n"
        "</urlset>\n",
    )

    robots_content = (
        f"# {site['name']} — AI Search & Crawler Policy\n"
        f"# LLMs index: {base_url}/llms.txt\n\n"
        "User-agent: *\nAllow: /\n\n"
        "User-agent: OAI-SearchBot\nAllow: /\n\n"
        "User-agent: ChatGPT-User\nAllow: /\n\n"
        "User-agent: PerplexityBot\nAllow: /\n\n"
        "User-agent: Claude-SearchBot\nAllow: /\n\n"
        "User-agent: Claude-Web\nAllow: /\n\n"
        "User-agent: Google-Extended\nAllow: /\n\n"
        "User-agent: GPTBot\nAllow: /\n\n"
        "User-agent: ClaudeBot\nAllow: /\n\n"
        f"Sitemap: {base_url}/sitemap.xml\n"
    )
    write_text(dist / "robots.txt", robots_content)

    llms_content = (
        f"# {site['name']}\n\n"
        f"> {site['tagline']}. 100% browser-local execution with strict default-src 'none'; connect-src 'none' CSP.\n\n"
        "## Interactive Zero-Upload SRE & Statuspage Tools\n\n"
        f"- [SLA Error-Budget & Burn-Rate Calculator (99.0%-99.999%)]({base_url}/tools/sla-error-budget-calculator/): Compute daily, weekly, monthly, quarterly, and annual downtime budgets and Google SRE multi-window burn rates.\n"
        f"- [Incident Timeline -> MTTR/MTBF & Blameless Postmortem Generator]({base_url}/tools/mttr-postmortem-generator/): Convert incident timelines into TTD, MTTA, TTM, MTTR, MTBF, and exportable POSTMORTEM.md reports.\n"
        f"- [Statuspage v2 / Slack / PagerDuty Webhook JSON Validator]({base_url}/tools/statuspage-webhook-validator/): Validate incident webhook schemas, ISO-8601 timestamps, and catch hardcoded Slack/PagerDuty secret leaks.\n\n"
        "## Interactive Sandboxes, Playbooks & White-Label Previews\n\n"
        "- [Live White-Label AI FinOps & Provider SLA CFO Dossier Preview](https://allengoldon.github.io/previews/ai-finops-cfo-sla-dossier.html): Interactive Print-to-PDF executive SLA & FinOps deliverable.\n"
        "- [DevSecOps Dockerfile & CISA KEV 4-Tier SLA Sandbox](https://allengoldon.github.io/demos/devsecops-dockerfile-kev-sandbox.html): Zero-upload Dockerfile supply-chain linter with SARIF 2.1.0 export.\n"
        "- [Local CSV & Invoice Auditor Sandbox](https://allengoldon.github.io/demos/local-csv-invoice-auditor-sandbox.html): Zero-upload browser CSV duplicate and formula-injection auditor.\n"
        "- [LLM FinOps & Prompt Caching CFO Guide](https://allengoldon.github.io/guides/llm-api-pricing-finops-prompt-caching-cfo-guide.html): Token economics, caching break-even math, and provider SLA budgeting.\n"
        "- [OpenAPI Breaking-Change CI PR Gate Guide](https://allengoldon.github.io/guides/openapi-breaking-change-ci-pr-gate-guide.html): Prevent silent upstream API breakages from burning error budgets.\n"
        "- [DevPulse Technical Playbooks Directory (8 Guides)](https://allengoldon.github.io/guides/index.html): Complete index of SRE, FinOps, DevSecOps, GEO, MCP, and E-Invoice guides.\n\n"
        "## Autonomous Monitoring MCPs (23 Live on Apify) & Production Automation Kits\n\n"
        "- [SaaS & AI Statuspage Incident Radar MCP (Apify)](https://apify.com/devpulse_labs/saas-ai-statuspage-incident-radar-mcp): Monitor 21+ Cloud, AI & SaaS Statuspage v2 outage feeds, 30d SLA %, and MTTR via Apify Hosted MCP.\n"
        "- [SaaS & AI Statuspage Incident Radar MCP (GitHub uvx)](https://github.com/allengoldon/saas-ai-statuspage-incident-radar-mcp): Open-source zero-clone uvx MCP repository.\n"
        "- [API Changelog & Breaking Monitor (Apify Store)](https://apify.com/devpulse_labs/api-changelog-breaking-monitor): Track upstream OpenAPI diffs, GitHub Releases, and changelogs for breaking changes before they hit production SLAs.\n"
        "- [AI Engineering FinOps & Provider SLA Control Pack ($39 Solo / $79 Team)](https://havsoul.gumroad.com/l/ai-finops-provider-sla-control-pack): Automated provider SLA scoring, LLM token-cost governance, printable CFO HTML/PDF dossier & CI gates.\n"
        "- [OpsGuard Automation Pack ($29/$49/$79)](https://havsoul.gumroad.com/l/opsguard-automation-pack): Production-grade n8n & Make anti-flap uptime/SSL alerting, webhook routing, and reconciliation workflows.\n"
        "- [DevSecOps & Vendor KYB Evidence Pack ($29 Solo / $59 Team)](https://havsoul.gumroad.com/l/devsecops-evidence-pack): Zero-dependency security audit CLI, SOC 2 40Q bank, and white-label evidence dossiers.\n"
        "- [DevPulse All-Access B2B & MCP Bundle ($99 Solo / $149 Agency)](https://havsoul.gumroad.com/l/devpulse-all-access-bundle): Complete source code across flagship B2B kits + Unified Audit Runner + All-23 Apify MCP bridges.\n"
    )
    write_text(dist / "llms.txt", llms_content)

    file_hashes: dict[str, str] = {}
    for file_path in sorted(dist.rglob("*")):
        if file_path.is_file():
            rel = str(file_path.relative_to(dist)).replace("\\", "/")
            file_hashes[rel] = hashlib.sha256(file_path.read_bytes()).hexdigest()

    html_count = len(list(dist.rglob("*.html")))
    build_manifest = {
        "name": site["name"],
        "base_url": base_url,
        "built_at": datetime.now(timezone.utc).isoformat(),
        "page_count": html_count,
        "file_count": len(file_hashes),
        "files": file_hashes,
    }
    write_text(dist / "build-manifest.json", json.dumps(build_manifest, indent=2) + "\n")
    return build_manifest


def sync_dist_to_root(project_root: Path = PROJECT_ROOT) -> list[str]:
    dist = project_root / "dist"
    synced: list[str] = []
    for fname in SYNC_ROOT_FILES:
        src = dist / fname
        if src.is_file():
            shutil.copy2(src, project_root / fname)
            synced.append(fname)
    for dname in SYNC_ROOT_DIRS:
        src_dir = dist / dname
        dst_dir = project_root / dname
        if dst_dir.exists():
            shutil.rmtree(dst_dir)
        if src_dir.is_dir():
            shutil.copytree(src_dir, dst_dir)
            synced.append(dname)
    return synced


def main() -> int:
    info = build_site(PROJECT_ROOT)
    synced = sync_dist_to_root(PROJECT_ROOT)
    print(f"Built {info['page_count']} HTML pages ({info['file_count']} files); synced {len(synced)} entries to root.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
