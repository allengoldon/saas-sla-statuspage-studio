/*
 * DevPulse SaaS SLA & Statuspage Studio — Pure Deterministic SRE Engine
 * 100% client-side, zero DOM/network dependencies, tested in macOS jsc & Node.
 */
(function (root) {
  "use strict";

  var SLA_TIERS = [99.0, 99.5, 99.9, 99.95, 99.99, 99.995, 99.999];

  var WINDOWS = [
    { id: "daily", label: "Daily (24h)", days: 1 },
    { id: "weekly", label: "Weekly (7d)", days: 7 },
    { id: "monthly_28d", label: "Monthly (28d Feb)", days: 28 },
    { id: "monthly_30d", label: "Monthly (30d Billing)", days: 30 },
    { id: "monthly_avg", label: "Monthly Avg (30.4375d)", days: 30.4375 },
    { id: "quarterly_90d", label: "Quarterly (90d)", days: 90 },
    { id: "quarterly_avg", label: "Quarterly Avg (91.3125d)", days: 91.3125 },
    { id: "annual_365d", label: "Annual (365d)", days: 365 },
    { id: "annual_365_25d", label: "Annual Leap Avg (365.25d)", days: 365.25 }
  ];

  var BURN_ALERTS = [
    { name: "Critical Fast Burn (Page)", windowLabel: "1h long / 5m short", burnRate: 14.4, budgetPct: 2.0, severity: "PAGE" },
    { name: "High Burn (Page)", windowLabel: "6h long / 30m short", burnRate: 6.0, budgetPct: 5.0, severity: "PAGE" },
    { name: "Elevated Slow Burn (Ticket)", windowLabel: "24h long / 2h short", burnRate: 3.0, budgetPct: 10.0, severity: "TICKET" },
    { name: "Nominal Sustainable Rate", windowLabel: "30d full window", burnRate: 1.0, budgetPct: 100.0, severity: "INFO" }
  ];

  var STARTER_INCIDENTS = {
    ai_gateway_rate_limit: {
      label: "AI API Gateway 429 Saturation",
      title: "AI Inference Gateway 429 Rate-Limit Cascade",
      service: "api.gateway / llm-router",
      severity: "SEV-1",
      slaTargetPct: 99.95,
      windowDays: 30,
      priorIncidentsCount: 1,
      ownerTeam: "Platform & Edge SRE",
      impactSummary: "38% of synchronous /v1/completions calls returned HTTP 429/503 for 27 minutes across us-east-1.",
      rootCause: "Upstream provider burst quota changed without graceful circuit-breaker fallback to secondary region.",
      timelineText: [
        "2026-12-09T14:02:00Z | START | Upstream LLM Quota | Upstream burst limit tightened; 5xx/429 error ratio crossed 5% SLO threshold",
        "2026-12-09T14:05:30Z | DETECT | Alertmanager | Multi-window 14.4x error-budget burn alert fired to #sre-incidents and PagerDuty",
        "2026-12-09T14:07:00Z | ACK | On-Call SRE | Primary on-call acknowledged page and opened incident bridge",
        "2026-12-09T14:18:00Z | MITIGATE | Traffic Eng | Enabled secondary provider weighted failover (80/20) and shed non-critical batch jobs",
        "2026-12-09T14:29:00Z | RESOLVE | On-Call SRE | Error rate returned below 0.1% for 10 consecutive minutes; full traffic stabilized"
      ].join("\n")
    },
    cloudflare_bgp_edge: {
      label: "Edge TLS Handshake Timeout",
      title: "EU-West Edge TLS Handshake Timeout & WAF Latency",
      service: "edge-ingress / tls-terminator",
      severity: "SEV-1",
      slaTargetPct: 99.99,
      windowDays: 30,
      priorIncidentsCount: 0,
      ownerTeam: "Core Networking",
      impactSummary: "EU-West API clients experienced elevated TLS handshake timeouts (p99 > 8s) for 16 minutes.",
      rootCause: "Stale OCSP stapling cache combined with synchronous certificate validation fallback.",
      timelineText: [
        "2026-12-08T09:10:00Z | START | Edge Proxy | OCSP staple expiry triggered synchronous upstream CA lookups",
        "2026-12-08T09:12:00Z | DETECT | Synthetic Probes | Frankfurt & Dublin synthetic probes failed TLS handshake SLA",
        "2026-12-08T09:13:30Z | ACK | NetOps Lead | Incident commander declared SEV-1 and pinned statuspage component to partial_outage",
        "2026-12-08T09:21:00Z | MITIGATE | Core Networking | Bypassed blocking OCSP check and shifted EU-West PoP traffic",
        "2026-12-08T09:26:00Z | RESOLVE | NetOps Lead | OCSP daemon restarted with pre-warmed cache; p99 handshake latency restored < 45ms"
      ].join("\n")
    },
    postgres_replica_lag: {
      label: "Postgres Read-Replica Lag",
      title: "Primary Postgres Read-Replica Replication Lag & Checkout 503",
      service: "orders-db / billing-api",
      severity: "SEV-2",
      slaTargetPct: 99.9,
      windowDays: 30,
      priorIncidentsCount: 2,
      ownerTeam: "Data Infrastructure",
      impactSummary: "Read-only order history queries timed out and 4.2% of checkout retries hit connection pool exhaustion.",
      rootCause: "Unbounded backfill migration held long-running lock preventing WAL replay on read replicas.",
      timelineText: [
        "2026-12-07T18:40:00Z | START | Migration Job | Backfill batch job started without statement_timeout on primary cluster",
        "2026-12-07T18:46:00Z | DETECT | DB Telemetry | Replica lag exceeded 180s and PgBouncer queue depth breached threshold",
        "2026-12-07T18:49:00Z | ACK | DBA On-Call | Triaged pg_stat_activity and identified blocking backfill PID",
        "2026-12-07T18:54:00Z | MITIGATE | DBA On-Call | Terminated backfill PID and routed critical reads temporarily to primary pool",
        "2026-12-07T19:03:00Z | RESOLVE | Data Infra | Replica lag drained to 0.2s and checkout latency returned to baseline"
      ].join("\n")
    },
    webhook_consumer_oom: {
      label: "Webhook Worker OOM Loop",
      title: "Async Webhook Consumer OOM CrashLoop & Dead-Letter Backlog",
      service: "webhook-dispatcher",
      severity: "SEV-2",
      slaTargetPct: 99.95,
      windowDays: 30,
      priorIncidentsCount: 1,
      ownerTeam: "Integrations SRE",
      impactSummary: "Customer Slack and PagerDuty webhook deliveries were delayed up to 34 minutes.",
      rootCause: "Oversized 12MB payload batch deserialized concurrently without per-worker memory ceiling.",
      timelineText: [
        "2026-12-06T22:15:00Z | START | Queue Consumer | Burst of 12MB batch payloads triggered container OOMKills",
        "2026-12-06T22:21:00Z | DETECT | Queue Depth Alert | Dead-letter queue depth crossed 2,500 undelivered webhooks",
        "2026-12-06T22:24:00Z | ACK | Integrations On-Call | Inspected pod CrashLoopBackOff logs and heap dumps",
        "2026-12-06T22:36:00Z | MITIGATE | Integrations On-Call | Reduced worker concurrency from 32 to 8 and bumped memory limit to 2Gi",
        "2026-12-06T22:49:00Z | RESOLVE | Integrations On-Call | Backlogged webhook queue drained with zero dropped events"
      ].join("\n")
    }
  };

  var WEBHOOK_PRESETS = {
    statuspage_summary: {
      label: "Statuspage v2 Summary",
      mode: "statuspage_v2",
      payload: {
        page: {
          id: "kctbh9vrtdwd",
          name: "CloudEdge API Platform",
          url: "https://status.example.com",
          updated_at: "2026-12-09T14:29:00.000Z"
        },
        status: {
          indicator: "major",
          description: "Partial System Outage"
        },
        components: [
          { id: "cmp-api", name: "Core Inference API", status: "major_outage", updated_at: "2026-12-09T14:05:30Z" },
          { id: "cmp-web", name: "Dashboard & Auth", status: "operational", updated_at: "2026-12-09T14:00:00Z" }
        ],
        incidents: [
          {
            id: "inc-20261209-01",
            name: "Elevated 429 & 503 errors on Inference API",
            status: "monitoring",
            impact: "major",
            created_at: "2026-12-09T14:02:00Z",
            updated_at: "2026-12-09T14:18:00Z",
            resolved_at: null,
            shortlink: "https://status.example.com/incidents/inc-20261209-01"
          }
        ]
      }
    },
    slack_block_kit: {
      label: "Slack Block Kit Alert",
      mode: "slack_webhook",
      payload: {
        text: "[SEV-1] Inference API 429 Cascade — Error Budget Burn 14.4x",
        blocks: [
          {
            type: "header",
            text: { type: "plain_text", text: "SEV-1 Incident: Inference API Latency & 429s" }
          },
          {
            type: "section",
            fields: [
              { type: "mrkdwn", text: "*Service:*\napi.gateway" },
              { type: "mrkdwn", text: "*Burn Rate:*\n14.4x (2% monthly budget/hr)" }
            ]
          },
          {
            type: "context",
            elements: [
              { type: "mrkdwn", text: "Started: 2026-12-09T14:02:00Z | Statuspage: https://status.example.com" }
            ]
          }
        ]
      }
    },
    pagerduty_events_v2: {
      label: "PagerDuty Events v2",
      mode: "pagerduty_v2",
      payload: {
        routing_key: "${PAGERDUTY_ROUTING_KEY}",
        event_action: "trigger",
        dedup_key: "slo-burn-api-gateway-20261209",
        payload: {
          summary: "SEV-1: Core Inference API 14.4x error-budget burn rate in us-east-1",
          timestamp: "2026-12-09T14:05:30.000Z",
          source: "alertmanager-us-east-1",
          severity: "critical",
          component: "llm-router",
          group: "platform-sre",
          class: "slo-burn-rate",
          custom_details: {
            sla_target_pct: 99.95,
            error_rate_pct: 5.4,
            runbook_url: "https://runbooks.example.com/llm-router-429"
          }
        }
      }
    },
    leaky_unhardened: {
      label: "Leaky Unhardened Payload",
      mode: "auto",
      payload: {
        webhook_url: ["https://hooks.slack", ".com/services/", "T00000000/", "B00000000/", "XXXXXXXXXXXXXXXXXXXXXXXX"].join(""),
        routing_key: ["a1b2c3d4e5f60718", "293a4b5c6d7e8f90"].join(""),
        event_action: "page_now",
        payload: {
          summary: "Database down",
          timestamp: "not-an-iso-timestamp",
          source: "db-01",
          severity: "urgent",
          runbook: "http://internal-wiki.example.com/db-failover"
        }
      }
    }
  };

  function roundTo(val, digits) {
    var factor = Math.pow(10, digits);
    return Math.round(val * factor) / factor;
  }

  function formatDurationMinutes(totalMinutes) {
    if (!isFinite(totalMinutes) || totalMinutes < 0) {
      return "0s";
    }
    var totalSeconds = Math.round(totalMinutes * 60);
    var days = Math.floor(totalSeconds / 86400);
    var remAfterDays = totalSeconds % 86400;
    var hours = Math.floor(remAfterDays / 3600);
    var remAfterHours = remAfterDays % 3600;
    var mins = Math.floor(remAfterHours / 60);
    var secs = remAfterHours % 60;
    var parts = [];
    if (days > 0) { parts.push(days + "d"); }
    if (hours > 0) { parts.push(hours + "h"); }
    if (mins > 0) { parts.push(mins + "m"); }
    if (secs > 0 || parts.length === 0) { parts.push(secs + "s"); }
    return parts.join(" ");
  }

  function calculateSlaBudget(rawOpts) {
    var opts = rawOpts || {};
    var slaPct = Number(opts.slaPct);
    if (!isFinite(slaPct) || slaPct <= 0 || slaPct >= 100) {
      return { ok: false, error: "SLA percentage must be strictly between 0 and 100 (e.g. 99.95)." };
    }
    var consumedMinutes = Number(opts.consumedMinutes);
    if (!isFinite(consumedMinutes) || consumedMinutes < 0) {
      consumedMinutes = 0;
    }
    var budgetWindowId = String(opts.budgetWindow || "monthly_30d");
    var selectedWin = null;
    var i;
    for (i = 0; i < WINDOWS.length; i += 1) {
      if (WINDOWS[i].id === budgetWindowId) {
        selectedWin = WINDOWS[i];
        break;
      }
    }
    if (!selectedWin) {
      selectedWin = WINDOWS[3]; // monthly_30d
    }

    var elapsedDays = Number(opts.elapsedDays);
    if (!isFinite(elapsedDays) || elapsedDays <= 0) {
      elapsedDays = selectedWin.days;
    }
    if (elapsedDays > selectedWin.days) {
      elapsedDays = selectedWin.days;
    }

    var errorFraction = (100 - slaPct) / 100;
    var windowRows = WINDOWS.map(function (w) {
      var totalMin = w.days * 1440;
      var allowedMin = totalMin * errorFraction;
      var allowedSec = allowedMin * 60;
      return {
        id: w.id,
        label: w.label,
        days: w.days,
        totalMinutes: totalMin,
        allowedMinutes: roundTo(allowedMin, 4),
        allowedHours: roundTo(allowedMin / 60, 4),
        allowedSeconds: roundTo(allowedSec, 2),
        humanDuration: formatDurationMinutes(allowedMin)
      };
    });

    var activeTotalMin = selectedWin.days * 1440;
    var activeBudgetMin = activeTotalMin * errorFraction;
    var remainingMin = activeBudgetMin - consumedMinutes;
    var consumedPct = activeBudgetMin > 0 ? (consumedMinutes / activeBudgetMin) * 100 : 100;
    var remainingPct = 100 - consumedPct;
    var elapsedRatio = elapsedDays / selectedWin.days;
    var expectedBurnAtPace = activeBudgetMin * elapsedRatio;
    var currentBurnRate = expectedBurnAtPace > 0 ? (consumedMinutes / expectedBurnAtPace) : 0;
    var projectedEndConsumedMin = elapsedRatio > 0 ? (consumedMinutes / elapsedRatio) : consumedMinutes;
    var achievedSlaPct = ((activeTotalMin - consumedMinutes) / activeTotalMin) * 100;

    var status = "HEALTHY";
    if (remainingMin <= 0) {
      status = "EXHAUSTED";
    } else if (consumedPct >= 75 || currentBurnRate >= 6) {
      status = "CRITICAL";
    } else if (consumedPct >= 40 || currentBurnRate >= 2) {
      status = "WARNING";
    }

    var burnAlerts = BURN_ALERTS.map(function (a) {
      var budgetMinsForAlert = activeBudgetMin * (a.budgetPct / 100);
      return {
        name: a.name,
        windowLabel: a.windowLabel,
        burnRate: a.burnRate,
        budgetPct: a.budgetPct,
        severity: a.severity,
        triggerMinutes: roundTo(budgetMinsForAlert, 2),
        humanDuration: formatDurationMinutes(budgetMinsForAlert)
      };
    });

    var comparisonMatrix = SLA_TIERS.map(function (tier) {
      var ef = (100 - tier) / 100;
      return {
        slaPct: tier,
        dailyHuman: formatDurationMinutes(1440 * ef),
        monthly30dHuman: formatDurationMinutes(43200 * ef),
        monthly30dMinutes: roundTo(43200 * ef, 3),
        quarterly90dHuman: formatDurationMinutes(129600 * ef),
        annual365dHuman: formatDurationMinutes(525600 * ef)
      };
    });

    var csvLines = [
      "window,days,allowed_minutes,allowed_hours,allowed_seconds,human_allowance,sla_target_pct"
    ];
    windowRows.forEach(function (r) {
      csvLines.push([
        '"' + r.label + '"',
        r.days,
        r.allowedMinutes,
        r.allowedHours,
        r.allowedSeconds,
        '"' + r.humanDuration + '"',
        slaPct
      ].join(","));
    });
    csvLines.push("");
    csvLines.push("metric,value");
    csvLines.push("active_window," + '"' + selectedWin.label + '"');
    csvLines.push("budget_minutes," + roundTo(activeBudgetMin, 3));
    csvLines.push("consumed_minutes," + roundTo(consumedMinutes, 3));
    csvLines.push("remaining_minutes," + roundTo(remainingMin, 3));
    csvLines.push("consumed_pct," + roundTo(consumedPct, 2));
    csvLines.push("current_burn_rate_x," + roundTo(currentBurnRate, 2));
    csvLines.push("achieved_sla_pct," + roundTo(achievedSlaPct, 5));
    csvLines.push("budget_status," + status);

    var mdLines = [
      "# SLA Error-Budget Summary (" + slaPct + "% Target)",
      "",
      "- **Selected Window:** " + selectedWin.label + " (" + roundTo(activeBudgetMin, 2) + "m total allowance / " + formatDurationMinutes(activeBudgetMin) + ")",
      "- **Consumed Downtime:** " + roundTo(consumedMinutes, 2) + "m (" + roundTo(consumedPct, 2) + "% of budget)",
      "- **Remaining Budget:** " + roundTo(remainingMin, 2) + "m (" + roundTo(remainingPct, 2) + "% remaining)",
      "- **Burn Rate (at " + elapsedDays + "d elapsed):** " + roundTo(currentBurnRate, 2) + "x — **" + status + "**",
      "- **Projected Window End Burn:** " + roundTo(projectedEndConsumedMin, 2) + "m | **Achieved SLA:** " + roundTo(achievedSlaPct, 4) + "%",
      "",
      "| Window | Allowed Downtime | Minutes | Seconds |",
      "| --- | --- | ---: | ---: |"
    ];
    windowRows.forEach(function (r) {
      mdLines.push("| " + r.label + " | " + r.humanDuration + " | " + r.allowedMinutes + " | " + r.allowedSeconds + " |");
    });

    return {
      ok: true,
      slaPct: slaPct,
      selectedWindow: selectedWin,
      elapsedDays: elapsedDays,
      budgetMinutes: roundTo(activeBudgetMin, 4),
      budgetHuman: formatDurationMinutes(activeBudgetMin),
      consumedMinutes: roundTo(consumedMinutes, 4),
      remainingMinutes: roundTo(remainingMin, 4),
      remainingHuman: formatDurationMinutes(Math.max(0, remainingMin)),
      consumedPct: roundTo(consumedPct, 2),
      remainingPct: roundTo(remainingPct, 2),
      burnRate: roundTo(currentBurnRate, 2),
      projectedEndMinutes: roundTo(projectedEndConsumedMin, 2),
      achievedSlaPct: roundTo(achievedSlaPct, 5),
      status: status,
      windows: windowRows,
      burnAlerts: burnAlerts,
      comparisonMatrix: comparisonMatrix,
      csvExport: csvLines.join("\n"),
      markdownExport: mdLines.join("\n")
    };
  }

  function normalizePhase(rawPhase) {
    var p = String(rawPhase || "NOTE").trim().toUpperCase();
    if (p === "IMPACT_START" || p === "TRIGGER" || p === "OUTAGE_START") { return "START"; }
    if (p === "ALERT" || p === "DETECTED") { return "DETECT"; }
    if (p === "ACKNOWLEDGED") { return "ACK"; }
    if (p === "MITIGATED" || p === "ROLLBACK") { return "MITIGATE"; }
    if (p === "RESOLVED" || p === "RECOVER" || p === "RECOVERY" || p === "END") { return "RESOLVE"; }
    return p;
  }

  function parseTimelineInput(rawText) {
    var text = String(rawText || "").trim();
    if (!text) {
      return { ok: false, error: "Incident timeline is empty. Load a starter incident or paste timestamped lines." };
    }
    var events = [];
    if (text.charAt(0) === "[" || text.charAt(0) === "{") {
      try {
        var parsed = JSON.parse(text);
        var list = Array.isArray(parsed) ? parsed : (Array.isArray(parsed.events) ? parsed.events : []);
        if (!list.length) {
          return { ok: false, error: "JSON timeline must contain an array of events with timestamp, phase, and summary." };
        }
        list.forEach(function (item, idx) {
          var ts = String(item.timestamp || item.time || item.at || "").trim();
          var ms = Date.parse(ts);
          if (!ts || isNaN(ms)) {
            throw new Error("Invalid ISO timestamp at JSON event #" + (idx + 1) + ": " + ts);
          }
          events.push({
            ms: ms,
            timestamp: new Date(ms).toISOString(),
            phase: normalizePhase(item.phase || item.type || "NOTE"),
            actor: String(item.actor || item.owner || "System").trim(),
            summary: String(item.summary || item.message || item.note || "Event recorded").trim()
          });
        });
      } catch (e) {
        return { ok: false, error: "Timeline JSON parse error: " + e.message };
      }
    } else {
      var lines = text.split(/\r?\n/);
      var lineNo = 0;
      for (lineNo = 0; lineNo < lines.length; lineNo += 1) {
        var line = lines[lineNo].trim();
        if (!line || line.indexOf("#") === 0) {
          continue;
        }
        var parts = line.split("|").map(function (s) { return s.trim(); });
        var tsStr = parts[0];
        var msVal = Date.parse(tsStr);
        if (!tsStr || isNaN(msVal)) {
          return {
            ok: false,
            error: "Line " + (lineNo + 1) + " has invalid timestamp '" + tsStr + "'. Expected format: 2026-12-09T14:02:00Z | START | Actor | Summary"
          };
        }
        var phaseVal = parts.length >= 2 ? normalizePhase(parts[1]) : "NOTE";
        var actorVal = parts.length >= 4 ? parts[2] : (parts.length === 3 ? "SRE" : "System");
        var summaryVal = parts.length >= 4 ? parts.slice(3).join(" | ") : (parts.length === 3 ? parts[2] : "Timeline event");
        events.push({
          ms: msVal,
          timestamp: new Date(msVal).toISOString(),
          phase: phaseVal,
          actor: actorVal,
          summary: summaryVal
        });
      }
    }

    if (events.length < 2) {
      return { ok: false, error: "Provide at least 2 timestamped timeline events (e.g. START and RESOLVE) to compute MTTR." };
    }
    events.sort(function (a, b) { return a.ms - b.ms; });
    return { ok: true, events: events };
  }

  function analyzeIncidentTimeline(rawInput) {
    var input = rawInput || {};
    var parsed = parseTimelineInput(input.timelineText);
    if (!parsed.ok) {
      return parsed;
    }
    var events = parsed.events;

    var startEv = null;
    var detectEv = null;
    var ackEv = null;
    var mitigateEv = null;
    var resolveEv = null;

    events.forEach(function (ev) {
      if (ev.phase === "START" && !startEv) { startEv = ev; }
      if (ev.phase === "DETECT" && !detectEv) { detectEv = ev; }
      if (ev.phase === "ACK" && !ackEv) { ackEv = ev; }
      if (ev.phase === "MITIGATE" && !mitigateEv) { mitigateEv = ev; }
      if (ev.phase === "RESOLVE") { resolveEv = ev; }
    });

    if (!startEv) { startEv = events[0]; }
    if (!detectEv) { detectEv = events.length > 1 ? events[1] : startEv; }
    if (!resolveEv) { resolveEv = events[events.length - 1]; }

    var totalDowntimeMin = Math.max(0, (resolveEv.ms - startEv.ms) / 60000);
    var ttdMin = Math.max(0, (detectEv.ms - startEv.ms) / 60000);
    var mttaMin = ackEv ? Math.max(0, (ackEv.ms - detectEv.ms) / 60000) : null;
    var ttmMin = mitigateEv ? Math.max(0, (mitigateEv.ms - detectEv.ms) / 60000) : Math.max(0, (resolveEv.ms - detectEv.ms) / 60000);
    var mttrMin = totalDowntimeMin;
    var resolveFromDetectMin = Math.max(0, (resolveEv.ms - detectEv.ms) / 60000);

    var slaTargetPct = Number(input.slaTargetPct);
    if (!isFinite(slaTargetPct) || slaTargetPct <= 0 || slaTargetPct >= 100) {
      slaTargetPct = 99.95;
    }
    var windowDays = Number(input.windowDays);
    if (!isFinite(windowDays) || windowDays <= 0) {
      windowDays = 30;
    }
    var priorIncidents = Number(input.priorIncidentsCount);
    if (!isFinite(priorIncidents) || priorIncidents < 0) {
      priorIncidents = 0;
    }
    var totalIncidents = 1 + Math.floor(priorIncidents);
    var windowTotalMin = windowDays * 1440;
    var uptimeHours = Math.max(0, (windowTotalMin - totalDowntimeMin) / 60);
    var mtbfHours = uptimeHours / totalIncidents;
    var monthlyBudgetMin = windowTotalMin * ((100 - slaTargetPct) / 100);
    var budgetConsumedPct = monthlyBudgetMin > 0 ? (totalDowntimeMin / monthlyBudgetMin) * 100 : 100;
    var achievedSlaPct = ((windowTotalMin - totalDowntimeMin) / windowTotalMin) * 100;

    var title = String(input.title || "Production Service Incident").trim();
    var service = String(input.service || "core-api").trim();
    var severity = String(input.severity || "SEV-1").trim();
    var ownerTeam = String(input.ownerTeam || "Platform SRE").trim();
    var impactSummary = String(input.impactSummary || "Customer-facing availability degradation observed during incident window.").trim();
    var rootCause = String(input.rootCause || "Contributing technical factors are documented below pending action item completion.").trim();

    var timelineTable = [
      "| Timestamp (UTC) | Phase | Actor | Event Summary |",
      "| --- | --- | --- | --- |"
    ];
    events.forEach(function (ev) {
      timelineTable.push("| `" + ev.timestamp + "` | **" + ev.phase + "** | " + ev.actor + " | " + ev.summary + " |");
    });

    var md = [
      "# Blameless Incident Postmortem: " + title,
      "",
      "| Field | Value |",
      "| --- | --- |",
      "| **Service / Component** | `" + service + "` |",
      "| **Severity** | **" + severity + "** |",
      "| **Incident Window (UTC)** | `" + startEv.timestamp + "` -> `" + resolveEv.timestamp + "` |",
      "| **Owner Team** | " + ownerTeam + " |",
      "| **Target SLA (" + windowDays + "d)** | " + slaTargetPct + "% (" + roundTo(monthlyBudgetMin, 2) + "m budget) |",
      "| **Budget Impact** | **" + roundTo(totalDowntimeMin, 2) + "m** (" + roundTo(budgetConsumedPct, 2) + "% of window error budget) |",
      "| **Window Availability** | " + roundTo(achievedSlaPct, 5) + "% |",
      "",
      "## 1. Executive Summary & Customer Impact",
      "",
      impactSummary,
      "",
      "## 2. SRE Reliability Metrics (TTD / MTTA / TTM / MTTR / MTBF)",
      "",
      "| Metric | Value | Definition |",
      "| --- | ---: | --- |",
      "| **TTD (Time to Detect)** | " + roundTo(ttdMin, 2) + " min (" + formatDurationMinutes(ttdMin) + ") | Impact start to first automated/human detection |",
      "| **MTTA (Time to Acknowledge)** | " + (mttaMin !== null ? roundTo(mttaMin, 2) + " min (" + formatDurationMinutes(mttaMin) + ")" : "N/A (add ACK)") + " | Detection to incident commander acknowledgment |",
      "| **TTM (Time to Mitigate)** | " + roundTo(ttmMin, 2) + " min (" + formatDurationMinutes(ttmMin) + ") | Detection to customer-facing mitigation |",
      "| **MTTR (Mean Time to Resolve)** | " + roundTo(mttrMin, 2) + " min (" + formatDurationMinutes(mttrMin) + ") | Total elapsed impact from START to RESOLVE |",
      "| **MTBF (" + totalIncidents + " incident(s) / " + windowDays + "d)** | " + roundTo(mtbfHours, 2) + " hrs | Mean uptime interval between incidents in window |",
      "",
      "## 3. Root Cause & Contributing Factors (Blameless)",
      "",
      "- **Primary Trigger:** " + rootCause,
      "- **Detection & Escalation Review:** Alerting detected degradation in " + roundTo(ttdMin, 2) + " minutes; mitigation stabilized customer traffic in " + roundTo(ttmMin, 2) + " minutes.",
      "",
      "## 4. Chronological Incident Timeline (UTC)",
      "",
      timelineTable.join("\n"),
      "",
      "## 5. What Went Well / Where We Got Lucky",
      "",
      "- Automated multi-window burn-rate / synthetic probes caught the anomaly within " + roundTo(ttdMin, 2) + "m.",
      "- Mitigation steps restored service without destructive data loss.",
      "",
      "## 6. Corrective Action Items",
      "",
      "| Priority | Action Item | Owner | Target SLA |",
      "| --- | --- | --- | --- |",
      "| P0 | Add automated circuit-breaker / rollback guard for trigger condition | " + ownerTeam + " | 7 days |",
      "| P1 | Tune synthetic probe & burn-rate alert thresholds to keep TTD <= 2m | " + ownerTeam + " | 14 days |",
      "| P2 | Rehearse failover runbook in next game-day drill | " + ownerTeam + " | 30 days |"
    ].join("\n");

    return {
      ok: true,
      title: title,
      service: service,
      severity: severity,
      events: events,
      startTimestamp: startEv.timestamp,
      detectTimestamp: detectEv.timestamp,
      ackTimestamp: ackEv ? ackEv.timestamp : null,
      mitigateTimestamp: mitigateEv ? mitigateEv.timestamp : null,
      resolveTimestamp: resolveEv.timestamp,
      ttdMinutes: roundTo(ttdMin, 2),
      mttaMinutes: mttaMin !== null ? roundTo(mttaMin, 2) : null,
      ttmMinutes: roundTo(ttmMin, 2),
      mttrMinutes: roundTo(mttrMin, 2),
      resolveFromDetectMinutes: roundTo(resolveFromDetectMin, 2),
      totalDowntimeMinutes: roundTo(totalDowntimeMin, 2),
      mtbfHours: roundTo(mtbfHours, 2),
      totalIncidents: totalIncidents,
      slaTargetPct: slaTargetPct,
      windowDays: windowDays,
      monthlyBudgetMinutes: roundTo(monthlyBudgetMin, 2),
      budgetConsumedPct: roundTo(budgetConsumedPct, 2),
      achievedSlaPct: roundTo(achievedSlaPct, 5),
      postmortemMarkdown: md
    };
  }

  function isValidIsoTimestamp(ts) {
    if (typeof ts !== "string" || !ts.trim()) {
      return false;
    }
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/.test(ts.trim())) {
      return false;
    }
    return !isNaN(Date.parse(ts.trim()));
  }

  function scanSecretAndTransportRisks(rawText, obj) {
    var findings = [];
    var text = typeof rawText === "string" ? rawText : JSON.stringify(obj);

    if (/https:\/\/hooks\.slack\.com\/services\/T[A-Z0-9]+\/B[A-Z0-9]+\/[A-Za-z0-9]+/i.test(text)) {
      findings.push({
        code: "SLACK_WEBHOOK_SECRET_URL",
        severity: "critical",
        title: "Hardcoded Slack Incoming Webhook URL",
        detail: "Replace live hooks.slack.com/services/... URL with ${SLACK_WEBHOOK_URL} environment secret reference before committing or sharing."
      });
    }
    if (/https:\/\/events\.pagerduty\.com/i.test(text) || /"routing_key"\s*:\s*"[a-f0-9]{32}"/i.test(text)) {
      findings.push({
        code: "PAGERDUTY_ROUTING_KEY_LITERAL",
        severity: "critical",
        title: "Hardcoded 32-char PagerDuty Integration/Routing Key",
        detail: "Literal 32-hex PagerDuty routing_key detected. Replace with ${PAGERDUTY_ROUTING_KEY} secret placeholder."
      });
    }
    if (/Bearer\s+[A-Za-z0-9._-]{16,}/i.test(text)) {
      findings.push({
        code: "HARDCODED_BEARER_TOKEN",
        severity: "critical",
        title: "Hardcoded Bearer Token Detected",
        detail: "Remove static Authorization Bearer token from webhook payload."
      });
    }
    if (/http:\/\/[^\s"']+/i.test(text)) {
      findings.push({
        code: "PLAINTEXT_HTTP_URL",
        severity: "warn",
        title: "Plaintext http:// Link in Payload",
        detail: "Upgrade runbook, statuspage, or webhook callback URLs to HTTPS."
      });
    }
    if (/169\.254\.169\.254|127\.0\.0\.1|localhost/i.test(text)) {
      findings.push({
        code: "INTERNAL_SSRF_ENDPOINT",
        severity: "warn",
        title: "Loopback or Cloud Metadata Host Reference",
        detail: "Avoid embedding loopback or 169.254.169.254 targets inside external webhook payloads."
      });
    }
    return findings;
  }

  function sanitizePayloadSecrets(obj) {
    var txt = JSON.stringify(obj, null, 2);
    txt = txt.replace(/https:\/\/hooks\.slack\.com\/services\/T[A-Z0-9]+\/B[A-Z0-9]+\/[A-Za-z0-9]+/gi, "${SLACK_WEBHOOK_URL}");
    txt = txt.replace(/("routing_key"\s*:\s*")[a-f0-9]{32}(")/gi, "$1${PAGERDUTY_ROUTING_KEY}$2");
    txt = txt.replace(/Bearer\s+[A-Za-z0-9._-]{16,}/gi, "Bearer ${API_TOKEN}");
    txt = txt.replace(/http:\/\//gi, "https://");
    return txt;
  }

  function detectWebhookFormat(obj) {
    if (obj && typeof obj === "object") {
      if (obj.page || obj.status || obj.incident || Array.isArray(obj.components) || Array.isArray(obj.incidents)) {
        return "statuspage_v2";
      }
      if (obj.event_action || (obj.routing_key && obj.payload)) {
        return "pagerduty_v2";
      }
      if (obj.event && obj.event.event_type && obj.event.data) {
        return "pagerduty_v3";
      }
      if (Array.isArray(obj.blocks) || Array.isArray(obj.attachments) || (typeof obj.text === "string" && !obj.page)) {
        return "slack_webhook";
      }
    }
    return "statuspage_v2";
  }

  function computeGrade(score) {
    if (score >= 95) { return "A+"; }
    if (score >= 85) { return "A"; }
    if (score >= 75) { return "B"; }
    if (score >= 60) { return "C"; }
    if (score >= 40) { return "D"; }
    return "F";
  }

  function validateWebhookPayload(rawInput, mode) {
    var text = typeof rawInput === "string" ? rawInput.trim() : JSON.stringify(rawInput);
    if (!text) {
      return { ok: false, error: "Payload input is empty. Paste Statuspage, Slack, or PagerDuty JSON." };
    }
    var obj;
    try {
      obj = typeof rawInput === "string" ? JSON.parse(text) : rawInput;
    } catch (e) {
      return { ok: false, error: "Invalid JSON syntax: " + e.message };
    }
    if (!obj || typeof obj !== "object" || Array.isArray(obj)) {
      return { ok: false, error: "Top-level webhook payload must be a JSON object." };
    }

    var format = (!mode || mode === "auto") ? detectWebhookFormat(obj) : mode;
    var findings = [];
    var schemaScore = 70;
    var hygieneScore = 30;

    var normalized = {
      title: "Webhook Incident Event",
      service: "external-service",
      severity: "SEV-2",
      status: "investigating",
      timestamp: new Date().toISOString()
    };

    if (format === "statuspage_v2") {
      var validIndicators = ["none", "maintenance", "minor", "major", "critical"];
      var validCompStatuses = ["operational", "degraded_performance", "partial_outage", "major_outage", "under_maintenance"];
      var validIncStatuses = ["investigating", "identified", "monitoring", "resolved", "scheduled", "in_progress", "verifying", "completed"];

      if (obj.page && typeof obj.page === "object") {
        if (!obj.page.name) {
          schemaScore -= 10;
          findings.push({ code: "SP_MISSING_PAGE_NAME", severity: "warn", title: "Statuspage page.name missing", detail: "Include page.name so downstream Slack/PagerDuty cards show the vendor name." });
        } else {
          normalized.service = String(obj.page.name);
        }
        if (obj.page.updated_at && !isValidIsoTimestamp(obj.page.updated_at)) {
          schemaScore -= 10;
          findings.push({ code: "SP_INVALID_PAGE_TS", severity: "critical", title: "Invalid page.updated_at ISO-8601 timestamp", detail: "Expected RFC3339 / ISO-8601 UTC timestamp." });
        }
      } else if (!obj.incident) {
        schemaScore -= 15;
        findings.push({ code: "SP_MISSING_PAGE", severity: "critical", title: "Missing Statuspage v2 `page` or `incident` object", detail: "Atlassian Statuspage v2 summary/webhook JSON requires `page` metadata or `incident` payload." });
      }

      if (obj.status && typeof obj.status === "object") {
        if (validIndicators.indexOf(obj.status.indicator) < 0) {
          schemaScore -= 15;
          findings.push({ code: "SP_BAD_INDICATOR", severity: "critical", title: "Invalid status.indicator enum: " + String(obj.status.indicator), detail: "Must be one of: " + validIndicators.join(", ") });
        } else {
          normalized.severity = obj.status.indicator === "critical" || obj.status.indicator === "major" ? "SEV-1" : "SEV-2";
        }
      }

      if (Array.isArray(obj.components)) {
        obj.components.forEach(function (c, idx) {
          if (!c || !c.name || validCompStatuses.indexOf(c.status) < 0) {
            schemaScore -= 8;
            findings.push({ code: "SP_BAD_COMPONENT", severity: "warn", title: "Invalid component #" + (idx + 1) + " status", detail: "Expected component.name and status in " + validCompStatuses.join(", ") });
          }
        });
      }

      var incList = Array.isArray(obj.incidents) ? obj.incidents : (obj.incident ? [obj.incident] : []);
      if (incList.length > 0) {
        var firstInc = incList[0];
        if (firstInc.name) { normalized.title = String(firstInc.name); }
        if (firstInc.status) {
          normalized.status = String(firstInc.status);
          if (validIncStatuses.indexOf(firstInc.status) < 0) {
            schemaScore -= 10;
            findings.push({ code: "SP_BAD_INC_STATUS", severity: "warn", title: "Unexpected incident.status: " + firstInc.status, detail: "Expected one of: " + validIncStatuses.join(", ") });
          }
        }
        if (firstInc.created_at) {
          if (!isValidIsoTimestamp(firstInc.created_at)) {
            schemaScore -= 10;
            findings.push({ code: "SP_BAD_INC_TS", severity: "critical", title: "Invalid incident.created_at timestamp", detail: "Use ISO-8601 UTC format (e.g. 2026-12-09T14:02:00Z)." });
          } else {
            normalized.timestamp = firstInc.created_at;
          }
        }
      } else if (!obj.status) {
        schemaScore -= 15;
        findings.push({ code: "SP_EMPTY_SIGNAL", severity: "critical", title: "No `status` or `incidents` signal found", detail: "Payload does not carry Statuspage operational status or incident data." });
      }
    } else if (format === "slack_webhook") {
      var hasText = typeof obj.text === "string" && obj.text.trim().length > 0;
      var hasBlocks = Array.isArray(obj.blocks) && obj.blocks.length > 0;
      if (!hasText && !hasBlocks) {
        schemaScore -= 30;
        findings.push({ code: "SLACK_NO_TEXT_OR_BLOCKS", severity: "critical", title: "Slack payload requires non-empty `text` or `blocks[]`", detail: "Incoming Webhooks reject payloads missing both fallback `text` and `blocks`." });
      }
      if (!hasText && hasBlocks) {
        schemaScore -= 10;
        findings.push({ code: "SLACK_NO_FALLBACK_TEXT", severity: "warn", title: "Missing top-level fallback `text`", detail: "Include top-level `text` for mobile push notifications and screen readers." });
      }
      if (hasText) {
        normalized.title = obj.text.slice(0, 120);
      }
      if (Array.isArray(obj.blocks)) {
        if (obj.blocks.length > 50) {
          schemaScore -= 15;
          findings.push({ code: "SLACK_TOO_MANY_BLOCKS", severity: "critical", title: "Slack Block Kit limit exceeded (> 50 blocks)", detail: "Slack Incoming Webhooks cap messages at 50 blocks." });
        }
        var allowedBlockTypes = ["section", "divider", "header", "context", "actions", "image", "rich_text"];
        obj.blocks.forEach(function (b, idx) {
          if (!b || allowedBlockTypes.indexOf(b.type) < 0) {
            schemaScore -= 10;
            findings.push({ code: "SLACK_BAD_BLOCK_TYPE", severity: "warn", title: "Unsupported Slack block type at index " + idx, detail: "Expected one of: " + allowedBlockTypes.join(", ") });
          }
        });
      }
    } else if (format === "pagerduty_v2") {
      var validActions = ["trigger", "acknowledge", "resolve"];
      var validSeverities = ["critical", "error", "warning", "info"];
      if (!obj.routing_key || typeof obj.routing_key !== "string") {
        schemaScore -= 20;
        findings.push({ code: "PD_MISSING_ROUTING_KEY", severity: "critical", title: "Missing `routing_key` field", detail: "PagerDuty Events API v2 requires a 32-char integration key (parameterize as ${PAGERDUTY_ROUTING_KEY} in templates)." });
      }
      if (validActions.indexOf(obj.event_action) < 0) {
        schemaScore -= 20;
        findings.push({ code: "PD_BAD_ACTION", severity: "critical", title: "Invalid `event_action`: " + String(obj.event_action), detail: "Must be one of: trigger, acknowledge, resolve." });
      } else {
        normalized.status = obj.event_action;
      }
      if (obj.event_action === "trigger" || (obj.payload && typeof obj.payload === "object")) {
        if (!obj.payload || typeof obj.payload !== "object") {
          schemaScore -= 25;
          findings.push({ code: "PD_MISSING_PAYLOAD", severity: "critical", title: "Missing `payload` object for trigger event", detail: "Events v2 `trigger` requires payload.summary, payload.source, and payload.severity." });
        } else {
          if (!obj.payload.summary) {
            schemaScore -= 15;
            findings.push({ code: "PD_MISSING_SUMMARY", severity: "critical", title: "Missing `payload.summary`", detail: "Summary string (<= 1024 chars) is mandatory." });
          } else {
            normalized.title = String(obj.payload.summary);
          }
          if (!obj.payload.source) {
            schemaScore -= 10;
            findings.push({ code: "PD_MISSING_SOURCE", severity: "critical", title: "Missing `payload.source`", detail: "Identify originating host/cluster/service." });
          } else {
            normalized.service = String(obj.payload.source);
          }
          if (validSeverities.indexOf(obj.payload.severity) < 0) {
            schemaScore -= 15;
            findings.push({ code: "PD_BAD_SEVERITY", severity: "critical", title: "Invalid `payload.severity`: " + String(obj.payload.severity), detail: "Must be critical, error, warning, or info." });
          } else {
            normalized.severity = obj.payload.severity === "critical" ? "SEV-1" : "SEV-2";
          }
          if (obj.payload.timestamp && !isValidIsoTimestamp(obj.payload.timestamp)) {
            schemaScore -= 10;
            findings.push({ code: "PD_BAD_TIMESTAMP", severity: "critical", title: "Invalid `payload.timestamp` ISO-8601 format", detail: "Expected UTC RFC3339 format like 2026-12-09T14:05:30.000Z." });
          } else if (obj.payload.timestamp) {
            normalized.timestamp = obj.payload.timestamp;
          }
        }
      }
    } else if (format === "pagerduty_v3") {
      if (!obj.event || !obj.event.event_type || !obj.event.data) {
        schemaScore -= 30;
        findings.push({ code: "PD_V3_INVALID", severity: "critical", title: "Missing PagerDuty V3 `event.event_type` or `event.data`", detail: "PagerDuty V3 Webhooks wrap payloads in `event: { id, event_type, occurred_at, data }`." });
      } else {
        normalized.title = String(obj.event.data.title || obj.event.event_type);
        if (obj.event.occurred_at && !isValidIsoTimestamp(obj.event.occurred_at)) {
          schemaScore -= 10;
          findings.push({ code: "PD_V3_BAD_TS", severity: "warn", title: "Invalid `event.occurred_at` timestamp", detail: "Use ISO-8601 UTC timestamp." });
        } else if (obj.event.occurred_at) {
          normalized.timestamp = obj.event.occurred_at;
        }
      }
    }

    var secFindings = scanSecretAndTransportRisks(text, obj);
    secFindings.forEach(function (sf) {
      findings.push(sf);
      hygieneScore -= sf.severity === "critical" ? 15 : 6;
    });

    schemaScore = Math.max(0, Math.min(70, schemaScore));
    hygieneScore = Math.max(0, Math.min(30, hygieneScore));
    var totalScore = schemaScore + hygieneScore;
    var grade = computeGrade(totalScore);

    if (findings.length === 0) {
      findings.push({
        code: "WEBHOOK_PASS",
        severity: "pass",
        title: "Schema & Secret Hygiene Verified",
        detail: "Payload passes all structural, enum, ISO-8601, and zero-secret checks for " + format + "."
      });
    }

    var criticalCount = findings.filter(function (f) { return f.severity === "critical"; }).length;
    var warnCount = findings.filter(function (f) { return f.severity === "warn"; }).length;

    var hardenedJson = sanitizePayloadSecrets(obj);
    var mdReport = [
      "# Webhook Payload Audit Report (" + format + ")",
      "",
      "- **Grade:** " + grade + " (" + totalScore + " / 100)",
      "- **Critical Errors:** " + criticalCount + " | **Warnings:** " + warnCount,
      "- **Normalized Incident Title:** " + normalized.title,
      "- **Normalized Service / Severity:** `" + normalized.service + "` / **" + normalized.severity + "**",
      "",
      "## Diagnostics",
      ""
    ].concat(findings.map(function (f) {
      return "- **[" + f.severity.toUpperCase() + "] " + f.title + "** — " + f.detail;
    })).join("\n");

    return {
      ok: true,
      format: format,
      score: totalScore,
      schemaScore: schemaScore,
      hygieneScore: hygieneScore,
      grade: grade,
      criticalCount: criticalCount,
      warnCount: warnCount,
      findings: findings,
      normalizedIncident: normalized,
      hardenedJson: hardenedJson,
      markdownSummary: mdReport
    };
  }

  var api = {
    SLA_TIERS: SLA_TIERS,
    WINDOWS: WINDOWS,
    BURN_ALERTS: BURN_ALERTS,
    STARTER_INCIDENTS: STARTER_INCIDENTS,
    WEBHOOK_PRESETS: WEBHOOK_PRESETS,
    formatDurationMinutes: formatDurationMinutes,
    calculateSlaBudget: calculateSlaBudget,
    analyzeIncidentTimeline: analyzeIncidentTimeline,
    validateWebhookPayload: validateWebhookPayload
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.SreSlaEngine = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this);
