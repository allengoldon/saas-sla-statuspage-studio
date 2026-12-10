(function () {
  "use strict";

  var Engine = typeof globalThis !== "undefined" && globalThis.SreSlaEngine
    ? globalThis.SreSlaEngine
    : require("../src/js/sre-engine.js");

  function assert(cond, msg) {
    if (!cond) {
      throw new Error("ASSERTION FAILED: " + msg);
    }
  }

  function assertIncludes(haystack, needle, msg) {
    if (String(haystack).indexOf(needle) < 0) {
      throw new Error("ASSERTION FAILED (" + msg + "): expected " + JSON.stringify(needle) + " in:\n" + haystack);
    }
  }

  // Test 1: 99.0% - 99.999% SLA Error-Budget math across windows & burn rate
  var b9995 = Engine.calculateSlaBudget({
    slaPct: 99.95,
    budgetWindow: "monthly_30d",
    consumedMinutes: 10.8,
    elapsedDays: 15
  });
  assert(b9995.ok === true, "99.95% SLA calculation succeeded");
  assert(Math.abs(b9995.budgetMinutes - 21.6) < 0.01, "99.95% 30d budget must be 21.6m, got " + b9995.budgetMinutes);
  assert(Math.abs(b9995.consumedPct - 50.0) < 0.1, "10.8m of 21.6m must be 50%");
  assert(Math.abs(b9995.burnRate - 1.0) < 0.05, "10.8m at day 15 of 30 must be 1.0x burn rate, got " + b9995.burnRate);
  assert(b9995.status === "WARNING", "50% consumed at 1x should report WARNING, got " + b9995.status);
  assert(b9995.comparisonMatrix.length === 7, "Should compare 7 standard SLA tiers 99.0%-99.999%");
  assertIncludes(b9995.csvExport, "Monthly (30d Billing)", "CSV export includes monthly window");
  assertIncludes(b9995.markdownExport, "# SLA Error-Budget Summary (99.95% Target)", "Markdown export includes title");

  var b99999 = Engine.calculateSlaBudget({ slaPct: 99.999, budgetWindow: "annual_365d", consumedMinutes: 0, elapsedDays: 1 });
  assert(b99999.ok === true, "99.999% annual budget calculation succeeded");
  assert(Math.abs(b99999.budgetMinutes - 5.256) < 0.01, "99.999% 365d budget must be ~5.256m, got " + b99999.budgetMinutes);

  var badBudget = Engine.calculateSlaBudget({ slaPct: 100, budgetWindow: "monthly_30d" });
  assert(badBudget.ok === false, "100% SLA must return validation error");

  // Test 2: All 4 starter incidents parse cleanly into MTTR, MTBF, TTD, MTTA & Blameless Postmortem Markdown
  var incKeys = Object.keys(Engine.STARTER_INCIDENTS);
  assert(incKeys.length === 4, "Must include 4 starter incidents");
  incKeys.forEach(function (key) {
    var p = Engine.STARTER_INCIDENTS[key];
    var pm = Engine.analyzeIncidentTimeline(p);
    assert(pm.ok === true, "Starter incident failed: " + key + " -> " + pm.error);
    assert(pm.mttrMinutes > 0, "MTTR must be > 0 for " + key);
    assert(pm.mtbfHours > 0, "MTBF must be > 0 for " + key);
    assertIncludes(pm.postmortemMarkdown, "# Blameless Incident Postmortem:", "Postmortem heading present");
    assertIncludes(pm.postmortemMarkdown, "| **MTTR (Mean Time to Resolve)** |", "Postmortem MTTR row present");
  });

  // Exact metric check on ai_gateway_rate_limit (14:02:00Z -> 14:29:00Z = 27m, detect 14:05:30Z = 3.5m, ack 14:07:00Z = 1.5m)
  var aiPm = Engine.analyzeIncidentTimeline(Engine.STARTER_INCIDENTS.ai_gateway_rate_limit);
  assert(Math.abs(aiPm.mttrMinutes - 27) < 0.01, "Expected 27m MTTR, got " + aiPm.mttrMinutes);
  assert(Math.abs(aiPm.ttdMinutes - 3.5) < 0.01, "Expected 3.5m TTD, got " + aiPm.ttdMinutes);
  assert(Math.abs(aiPm.mttaMinutes - 1.5) < 0.01, "Expected 1.5m MTTA, got " + aiPm.mttaMinutes);

  // Test 3: JSON array timeline input also supported
  var jsonPm = Engine.analyzeIncidentTimeline({
    title: "API Outage",
    service: "auth-service",
    slaTargetPct: 99.9,
    windowDays: 30,
    priorIncidentsCount: 0,
    timelineText: JSON.stringify([
      { timestamp: "2026-12-09T10:00:00Z", phase: "START", actor: "Monitor", summary: "Auth 500s" },
      { timestamp: "2026-12-09T10:04:00Z", phase: "DETECT", actor: "Alert", summary: "Paged" },
      { timestamp: "2026-12-09T10:15:00Z", phase: "RESOLVE", actor: "SRE", summary: "Restarted pool" }
    ])
  });
  assert(jsonPm.ok === true && Math.abs(jsonPm.mttrMinutes - 15) < 0.01, "JSON array timeline failed");

  // Test 4: Valid Statuspage v2, Slack Block Kit & PagerDuty Events v2 presets score A+ (100)
  ["statuspage_summary", "slack_block_kit", "pagerduty_events_v2"].forEach(function (presetKey) {
    var preset = Engine.WEBHOOK_PRESETS[presetKey];
    var res = Engine.validateWebhookPayload(JSON.stringify(preset.payload), preset.mode);
    assert(res.ok === true, "Preset validation failed for " + presetKey);
    assert(res.score === 100 && res.grade === "A+", "Preset " + presetKey + " expected 100/A+, got " + res.score + "/" + res.grade);
  });

  // Test 5: Leaky unhardened webhook flags Slack URL, PagerDuty 32-hex routing_key, bad enum, bad timestamp, and http://
  var synSlackUrl = "https://hooks.slack." + "com/services/T11111111/B22222222/abcdefghijklmnop12345678";
  var synRoutingKey = "0123456789abcdef" + "0123456789abcdef";
  var leaky = {
    webhook_url: synSlackUrl,
    routing_key: synRoutingKey,
    event_action: "page_now",
    payload: {
      summary: "DB error",
      timestamp: "bad-ts",
      source: "db-01",
      severity: "urgent",
      runbook: "http://wiki.internal/db"
    }
  };
  var leakyRes = Engine.validateWebhookPayload(JSON.stringify(leaky), "pagerduty_v2");
  assert(leakyRes.ok === true, "Leaky validation should return structured findings");
  assert(leakyRes.score < 60, "Leaky payload must score < 60, got " + leakyRes.score);
  var codes = leakyRes.findings.map(function (f) { return f.code; }).join(",");
  assertIncludes(codes, "SLACK_WEBHOOK_SECRET_URL", "Detects hardcoded Slack webhook URL");
  assertIncludes(codes, "PAGERDUTY_ROUTING_KEY_LITERAL", "Detects literal 32-hex routing_key");
  assertIncludes(codes, "PD_BAD_ACTION", "Detects invalid event_action");
  assertIncludes(codes, "PD_BAD_SEVERITY", "Detects invalid severity");
  assertIncludes(codes, "PD_BAD_TIMESTAMP", "Detects invalid ISO-8601 timestamp");
  assertIncludes(codes, "PLAINTEXT_HTTP_URL", "Detects plaintext http:// URL");
  assertIncludes(leakyRes.hardenedJson, "${SLACK_WEBHOOK_URL}", "Sanitizes Slack webhook URL");
  assertIncludes(leakyRes.hardenedJson, "${PAGERDUTY_ROUTING_KEY}", "Sanitizes PagerDuty routing_key");

  print("ALL_JS_TESTS_PASSED=5");
})();
