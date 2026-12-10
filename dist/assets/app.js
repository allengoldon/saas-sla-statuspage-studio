/*
 * DevPulse SaaS SLA & Statuspage Studio — Zero-Upload Browser Controller
 * Strict CSP compatible: no inline scripts, DOM textContent/createElement only, zero eval, connect-src 'none'.
 */
(function () {
  "use strict";

  var Engine = typeof globalThis !== "undefined" ? globalThis.SreSlaEngine : null;

  var state = {
    activeMode: "budget",
    budgetOutputMode: "csv",
    webhookOutputMode: "hardened",
    lastBudget: null,
    lastPostmortem: null,
    lastWebhook: null
  };

  function byId(id) {
    return typeof document !== "undefined" && document.getElementById ? document.getElementById(id) : null;
  }

  function clearChildren(el) {
    while (el && el.firstChild) {
      el.removeChild(el.firstChild);
    }
  }

  function showToast(msg) {
    var toast = byId("toastMsg");
    if (!toast) { return; }
    toast.textContent = msg;
    toast.classList.remove("hidden");
    if (typeof setTimeout === "function") {
      setTimeout(function () {
        toast.classList.add("hidden");
      }, 2500);
    }
  }

  function applyTheme(theme) {
    if (typeof document === "undefined" || !document.documentElement) { return; }
    var next = theme === "dark" ? "dark" : "light";
    document.documentElement.setAttribute("data-theme", next);
    var btn = byId("themeToggleBtn");
    if (btn) {
      btn.textContent = next === "dark" ? "Light Theme" : "Dark Theme";
    }
    try {
      if (typeof localStorage !== "undefined") {
        localStorage.setItem("devpulse_sla_studio_theme", next);
      }
    } catch (_e) {
      // Ignore storage errors
    }
  }

  function initTheme() {
    var saved = "light";
    try {
      if (typeof localStorage !== "undefined") {
        var raw = localStorage.getItem("devpulse_sla_studio_theme");
        if (raw === "dark" || raw === "light") { saved = raw; }
      }
    } catch (_e) {
      saved = "light";
    }
    applyTheme(saved);
    var btn = byId("themeToggleBtn");
    if (btn) {
      btn.addEventListener("click", function () {
        var cur = document.documentElement.getAttribute("data-theme") || "light";
        applyTheme(cur === "dark" ? "light" : "dark");
      });
    }
  }

  function fallbackCopy(content, label) {
    if (typeof document === "undefined" || !document.body) { return; }
    var ta = document.createElement("textarea");
    ta.value = content;
    ta.className = "sr-only-copy";
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand("copy");
      showToast((label || "Output") + " copied to clipboard.");
    } catch (_e) {
      showToast("Copy failed — select and copy manually.");
    }
    document.body.removeChild(ta);
  }

  function copyText(text, label) {
    var content = String(text || "");
    if (!content) {
      showToast("Nothing to copy yet.");
      return;
    }
    if (typeof navigator !== "undefined" && navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      navigator.clipboard.writeText(content).then(
        function () { showToast((label || "Output") + " copied to clipboard."); },
        function () { fallbackCopy(content, label); }
      );
      return;
    }
    fallbackCopy(content, label);
  }

  function downloadFile(content, filename, mimeType) {
    if (typeof Blob === "undefined" || typeof URL === "undefined" || typeof document === "undefined") { return; }
    var blob = new Blob([content], { type: mimeType || "text/plain;charset=utf-8" });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    if (typeof setTimeout === "function") {
      setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    }
  }

  function makeBadgeClass(severity) {
    if (severity === "pass" || severity === "INFO") { return "pill pill-success"; }
    if (severity === "warn" || severity === "TICKET") { return "pill pill-warn"; }
    return "pill pill-danger";
  }

  function appendFindingRow(container, badgeText, severity, titleText, detailText) {
    var row = document.createElement("div");
    row.className = "finding-row";

    var left = document.createElement("div");
    var titleEl = document.createElement("div");
    titleEl.className = "finding-title";
    titleEl.textContent = titleText;
    var detailEl = document.createElement("div");
    detailEl.className = "finding-detail";
    detailEl.textContent = detailText;
    left.appendChild(titleEl);
    left.appendChild(detailEl);

    var badge = document.createElement("span");
    badge.className = makeBadgeClass(severity);
    badge.textContent = badgeText;

    row.appendChild(left);
    row.appendChild(badge);
    container.appendChild(row);
  }

  function switchMode(mode) {
    state.activeMode = mode;
    var modeMap = {
      budget: { panel: "panelBudget", btn: "modeTabBudget" },
      postmortem: { panel: "panelPostmortem", btn: "modeTabPostmortem" },
      validator: { panel: "panelValidator", btn: "modeTabValidator" }
    };
    Object.keys(modeMap).forEach(function (k) {
      var panel = byId(modeMap[k].panel);
      var btn = byId(modeMap[k].btn);
      if (panel) {
        if (k === mode) { panel.classList.remove("hidden"); }
        else { panel.classList.add("hidden"); }
      }
      if (btn) {
        if (k === mode) { btn.classList.add("active"); }
        else { btn.classList.remove("active"); }
      }
    });
  }

  function renderBudgetOutput() {
    var outEl = byId("budgetOutputArea");
    var csvBtn = byId("budgetModeCsvBtn");
    var mdBtn = byId("budgetModeMdBtn");
    if (csvBtn) {
      if (state.budgetOutputMode === "csv") { csvBtn.classList.add("active"); }
      else { csvBtn.classList.remove("active"); }
    }
    if (mdBtn) {
      if (state.budgetOutputMode === "md") { mdBtn.classList.add("active"); }
      else { mdBtn.classList.remove("active"); }
    }
    if (!outEl || !state.lastBudget || !state.lastBudget.ok) {
      if (outEl) { outEl.value = ""; }
      return;
    }
    outEl.value = state.budgetOutputMode === "csv" ? state.lastBudget.csvExport : state.lastBudget.markdownExport;
  }

  function runBudgetCalculation() {
    if (!Engine) { return; }
    var slaEl = byId("slaTargetInput");
    var winEl = byId("slaWindowSelect");
    var conEl = byId("slaConsumedInput");
    var elpEl = byId("slaElapsedDaysInput");
    var errEl = byId("budgetErrorAlert");

    var res = Engine.calculateSlaBudget({
      slaPct: slaEl ? slaEl.value : 99.95,
      budgetWindow: winEl ? winEl.value : "monthly_30d",
      consumedMinutes: conEl ? conEl.value : 0,
      elapsedDays: elpEl ? elpEl.value : 15
    });

    if (!res.ok) {
      if (errEl) {
        errEl.textContent = res.error;
        errEl.classList.remove("hidden");
      }
      return;
    }
    if (errEl) { errEl.classList.add("hidden"); }
    state.lastBudget = res;

    var allowVal = byId("budgetAllowanceValue");
    var allowSub = byId("budgetAllowanceSub");
    var remVal = byId("budgetRemainingValue");
    var remSub = byId("budgetRemainingSub");
    var burnVal = byId("budgetBurnRateValue");
    var burnSub = byId("budgetBurnRateSub");
    var statVal = byId("budgetStatusValue");
    var statSub = byId("budgetStatusSub");

    if (allowVal) { allowVal.textContent = res.budgetHuman; }
    if (allowSub) { allowSub.textContent = res.budgetMinutes.toFixed(2) + "m in " + res.selectedWindow.label; }
    if (remVal) {
      remVal.textContent = res.remainingMinutes >= 0 ? res.remainingHuman : ("-" + Engine.formatDurationMinutes(Math.abs(res.remainingMinutes)));
      remVal.className = "kpi-value " + (res.remainingMinutes <= 0 ? "kpi-danger" : (res.remainingPct <= 25 ? "kpi-warn" : "kpi-success"));
    }
    if (remSub) { remSub.textContent = res.remainingPct.toFixed(1) + "% remaining (" + res.consumedPct.toFixed(1) + "% burned)"; }
    if (burnVal) {
      burnVal.textContent = res.burnRate.toFixed(2) + "x";
      burnVal.className = "kpi-value " + (res.burnRate >= 6 ? "kpi-danger" : (res.burnRate >= 2 ? "kpi-warn" : "kpi-info"));
    }
    if (burnSub) { burnSub.textContent = "Projected end: " + res.projectedEndMinutes.toFixed(1) + "m"; }
    if (statVal) {
      statVal.textContent = res.status;
      statVal.className = "kpi-value " + (res.status === "HEALTHY" ? "kpi-success" : (res.status === "WARNING" ? "kpi-warn" : "kpi-danger"));
    }
    if (statSub) { statSub.textContent = "Achieved SLA: " + res.achievedSlaPct.toFixed(4) + "%"; }

    var winBody = byId("budgetWindowsBody");
    if (winBody) {
      clearChildren(winBody);
      res.windows.forEach(function (w) {
        var tr = document.createElement("tr");
        var td1 = document.createElement("td");
        td1.textContent = w.label;
        var td2 = document.createElement("td");
        td2.textContent = w.humanDuration;
        var td3 = document.createElement("td");
        td3.textContent = w.allowedMinutes.toFixed(3) + " min";
        var td4 = document.createElement("td");
        td4.textContent = w.allowedSeconds.toFixed(1) + " sec";
        tr.appendChild(td1);
        tr.appendChild(td2);
        tr.appendChild(td3);
        tr.appendChild(td4);
        winBody.appendChild(tr);
      });
    }

    var burnBody = byId("burnAlertsBody");
    if (burnBody) {
      clearChildren(burnBody);
      res.burnAlerts.forEach(function (b) {
        var tr = document.createElement("tr");
        var td1 = document.createElement("td");
        td1.textContent = b.name;
        var td2 = document.createElement("td");
        td2.textContent = b.windowLabel;
        var td3 = document.createElement("td");
        td3.textContent = b.burnRate + "x (" + b.budgetPct + "%)";
        var td4 = document.createElement("td");
        td4.textContent = b.humanDuration + " (" + b.triggerMinutes + "m)";
        tr.appendChild(td1);
        tr.appendChild(td2);
        tr.appendChild(td3);
        tr.appendChild(td4);
        burnBody.appendChild(tr);
      });
    }

    var matBody = byId("slaMatrixBody");
    if (matBody) {
      clearChildren(matBody);
      res.comparisonMatrix.forEach(function (row) {
        var tr = document.createElement("tr");
        var td1 = document.createElement("td");
        td1.textContent = row.slaPct + "%";
        var td2 = document.createElement("td");
        td2.textContent = row.dailyHuman;
        var td3 = document.createElement("td");
        td3.textContent = row.monthly30dHuman;
        var td4 = document.createElement("td");
        td4.textContent = row.quarterly90dHuman;
        var td5 = document.createElement("td");
        td5.textContent = row.annual365dHuman;
        tr.appendChild(td1);
        tr.appendChild(td2);
        tr.appendChild(td3);
        tr.appendChild(td4);
        tr.appendChild(td5);
        matBody.appendChild(tr);
      });
    }

    renderBudgetOutput();
  }

  function loadIncidentPreset(key) {
    if (!Engine || !Engine.STARTER_INCIDENTS[key]) { return; }
    var p = Engine.STARTER_INCIDENTS[key];
    if (byId("incTitleInput")) { byId("incTitleInput").value = p.title; }
    if (byId("incServiceInput")) { byId("incServiceInput").value = p.service; }
    if (byId("incSeveritySelect")) { byId("incSeveritySelect").value = p.severity; }
    if (byId("incSlaTargetInput")) { byId("incSlaTargetInput").value = String(p.slaTargetPct); }
    if (byId("incWindowDaysInput")) { byId("incWindowDaysInput").value = String(p.windowDays); }
    if (byId("incPriorCountInput")) { byId("incPriorCountInput").value = String(p.priorIncidentsCount); }
    if (byId("incOwnerTeamInput")) { byId("incOwnerTeamInput").value = p.ownerTeam; }
    if (byId("incImpactInput")) { byId("incImpactInput").value = p.impactSummary; }
    if (byId("incRootCauseInput")) { byId("incRootCauseInput").value = p.rootCause; }
    if (byId("incTimelineInput")) { byId("incTimelineInput").value = p.timelineText; }
    runPostmortemGeneration();
  }

  function runPostmortemGeneration() {
    if (!Engine) { return; }
    var errEl = byId("incErrorAlert");
    var res = Engine.analyzeIncidentTimeline({
      title: byId("incTitleInput") ? byId("incTitleInput").value : "",
      service: byId("incServiceInput") ? byId("incServiceInput").value : "",
      severity: byId("incSeveritySelect") ? byId("incSeveritySelect").value : "SEV-1",
      slaTargetPct: byId("incSlaTargetInput") ? byId("incSlaTargetInput").value : 99.95,
      windowDays: byId("incWindowDaysInput") ? byId("incWindowDaysInput").value : 30,
      priorIncidentsCount: byId("incPriorCountInput") ? byId("incPriorCountInput").value : 0,
      ownerTeam: byId("incOwnerTeamInput") ? byId("incOwnerTeamInput").value : "Platform SRE",
      impactSummary: byId("incImpactInput") ? byId("incImpactInput").value : "",
      rootCause: byId("incRootCauseInput") ? byId("incRootCauseInput").value : "",
      timelineText: byId("incTimelineInput") ? byId("incTimelineInput").value : ""
    });

    if (!res.ok) {
      if (errEl) {
        errEl.textContent = res.error;
        errEl.classList.remove("hidden");
      }
      return;
    }
    if (errEl) { errEl.classList.add("hidden"); }
    state.lastPostmortem = res;

    if (byId("pmMttrValue")) { byId("pmMttrValue").textContent = res.mttrMinutes + "m"; }
    if (byId("pmMttrSub")) { byId("pmMttrSub").textContent = "TTM: " + res.ttmMinutes + "m · From detect: " + res.resolveFromDetectMinutes + "m"; }
    if (byId("pmTtdMttaValue")) { byId("pmTtdMttaValue").textContent = res.ttdMinutes + "m / " + (res.mttaMinutes !== null ? res.mttaMinutes + "m" : "N/A"); }
    if (byId("pmTtdMttaSub")) { byId("pmTtdMttaSub").textContent = "TTD (Detect) / MTTA (Acknowledge)"; }
    if (byId("pmMtbfValue")) { byId("pmMtbfValue").textContent = res.mtbfHours.toFixed(1) + "h"; }
    if (byId("pmMtbfSub")) { byId("pmMtbfSub").textContent = res.totalIncidents + " incident(s) over " + res.windowDays + "d"; }
    if (byId("pmBudgetImpactValue")) {
      byId("pmBudgetImpactValue").textContent = res.budgetConsumedPct.toFixed(1) + "%";
      byId("pmBudgetImpactValue").className = "kpi-value " + (res.budgetConsumedPct >= 100 ? "kpi-danger" : (res.budgetConsumedPct >= 50 ? "kpi-warn" : "kpi-success"));
    }
    if (byId("pmBudgetImpactSub")) { byId("pmBudgetImpactSub").textContent = res.totalDowntimeMinutes + "m of " + res.monthlyBudgetMinutes + "m budget"; }
    if (byId("pmOutputArea")) { byId("pmOutputArea").value = res.postmortemMarkdown; }
  }

  function renderWebhookOutput() {
    var outEl = byId("whOutputArea");
    var hardBtn = byId("whOutputModeHardenedBtn");
    var repBtn = byId("whOutputModeReportBtn");
    if (hardBtn) {
      if (state.webhookOutputMode === "hardened") { hardBtn.classList.add("active"); }
      else { hardBtn.classList.remove("active"); }
    }
    if (repBtn) {
      if (state.webhookOutputMode === "report") { repBtn.classList.add("active"); }
      else { repBtn.classList.remove("active"); }
    }
    if (!outEl || !state.lastWebhook || !state.lastWebhook.ok) {
      if (outEl) { outEl.value = ""; }
      return;
    }
    outEl.value = state.webhookOutputMode === "hardened" ? state.lastWebhook.hardenedJson : state.lastWebhook.markdownSummary;
  }

  function runWebhookValidation() {
    if (!Engine) { return; }
    var inputEl = byId("whJsonInput");
    var modeEl = byId("whFormatSelect");
    var errEl = byId("whErrorAlert");
    var raw = inputEl ? inputEl.value : "";
    var mode = modeEl ? modeEl.value : "auto";

    var res = Engine.validateWebhookPayload(raw, mode);
    if (!res.ok) {
      if (errEl) {
        errEl.textContent = res.error;
        errEl.classList.remove("hidden");
      }
      return;
    }
    if (errEl) { errEl.classList.add("hidden"); }
    state.lastWebhook = res;

    var badge = byId("whGradeBadge");
    if (badge) {
      badge.textContent = res.grade;
      badge.className = "grade-badge grade-" + res.grade.charAt(0);
    }
    if (byId("whScoreValue")) { byId("whScoreValue").textContent = res.score + " / 100"; }
    if (byId("whFormatValue")) { byId("whFormatValue").textContent = res.format; }
    if (byId("whCriticalValue")) {
      byId("whCriticalValue").textContent = String(res.criticalCount);
      byId("whCriticalValue").className = "kpi-value " + (res.criticalCount > 0 ? "kpi-danger" : "kpi-success");
    }
    if (byId("whWarnValue")) { byId("whWarnValue").textContent = String(res.warnCount); }

    var list = byId("whFindingsList");
    if (list) {
      clearChildren(list);
      res.findings.forEach(function (f) {
        appendFindingRow(list, f.severity.toUpperCase(), f.severity, f.title, f.detail);
      });
    }
    renderWebhookOutput();
  }

  function loadWebhookPreset(key) {
    if (!Engine || !Engine.WEBHOOK_PRESETS[key]) { return; }
    var p = Engine.WEBHOOK_PRESETS[key];
    if (byId("whFormatSelect")) { byId("whFormatSelect").value = p.mode; }
    if (byId("whJsonInput")) { byId("whJsonInput").value = JSON.stringify(p.payload, null, 2); }
    runWebhookValidation();
  }

  function bindEvents() {
    var tabBudget = byId("modeTabBudget");
    var tabPm = byId("modeTabPostmortem");
    var tabVal = byId("modeTabValidator");
    if (tabBudget) { tabBudget.addEventListener("click", function () { switchMode("budget"); }); }
    if (tabPm) { tabPm.addEventListener("click", function () { switchMode("postmortem"); }); }
    if (tabVal) { tabVal.addEventListener("click", function () { switchMode("validator"); }); }

    var presetBtns = [
      { id: "slaPreset990", val: "99.0" },
      { id: "slaPreset995", val: "99.5" },
      { id: "slaPreset999", val: "99.9" },
      { id: "slaPreset9995", val: "99.95" },
      { id: "slaPreset9999", val: "99.99" },
      { id: "slaPreset99995", val: "99.995" },
      { id: "slaPreset99999", val: "99.999" }
    ];
    presetBtns.forEach(function (item) {
      var btn = byId(item.id);
      if (btn) {
        btn.addEventListener("click", function () {
          if (byId("slaTargetInput")) { byId("slaTargetInput").value = item.val; }
          runBudgetCalculation();
        });
      }
    });

    if (byId("slaRunBtn")) { byId("slaRunBtn").addEventListener("click", runBudgetCalculation); }
    if (byId("slaWindowSelect")) { byId("slaWindowSelect").addEventListener("change", runBudgetCalculation); }
    if (byId("slaTargetInput")) { byId("slaTargetInput").addEventListener("change", runBudgetCalculation); }
    if (byId("slaConsumedInput")) { byId("slaConsumedInput").addEventListener("change", runBudgetCalculation); }
    if (byId("slaElapsedDaysInput")) { byId("slaElapsedDaysInput").addEventListener("change", runBudgetCalculation); }

    if (byId("budgetModeCsvBtn")) {
      byId("budgetModeCsvBtn").addEventListener("click", function () { state.budgetOutputMode = "csv"; renderBudgetOutput(); });
    }
    if (byId("budgetModeMdBtn")) {
      byId("budgetModeMdBtn").addEventListener("click", function () { state.budgetOutputMode = "md"; renderBudgetOutput(); });
    }
    if (byId("budgetCopyBtn")) {
      byId("budgetCopyBtn").addEventListener("click", function () {
        var el = byId("budgetOutputArea");
        copyText(el ? el.value : "", "SLA budget export");
      });
    }
    if (byId("budgetDownloadBtn")) {
      byId("budgetDownloadBtn").addEventListener("click", function () {
        var el = byId("budgetOutputArea");
        if (!el || !el.value) { showToast("Run SLA calculation first."); return; }
        var isCsv = state.budgetOutputMode === "csv";
        downloadFile(el.value, isCsv ? "sla-error-budget.csv" : "sla-error-budget.md", isCsv ? "text/csv;charset=utf-8" : "text/markdown;charset=utf-8");
      });
    }

    if (byId("incPresetAiBtn")) { byId("incPresetAiBtn").addEventListener("click", function () { loadIncidentPreset("ai_gateway_rate_limit"); }); }
    if (byId("incPresetEdgeBtn")) { byId("incPresetEdgeBtn").addEventListener("click", function () { loadIncidentPreset("cloudflare_bgp_edge"); }); }
    if (byId("incPresetDbBtn")) { byId("incPresetDbBtn").addEventListener("click", function () { loadIncidentPreset("postgres_replica_lag"); }); }
    if (byId("incPresetWebhookBtn")) { byId("incPresetWebhookBtn").addEventListener("click", function () { loadIncidentPreset("webhook_consumer_oom"); }); }
    if (byId("incRunBtn")) { byId("incRunBtn").addEventListener("click", runPostmortemGeneration); }

    if (byId("incSyncToBudgetBtn")) {
      byId("incSyncToBudgetBtn").addEventListener("click", function () {
        if (!state.lastPostmortem || !state.lastPostmortem.ok) { runPostmortemGeneration(); }
        if (state.lastPostmortem && state.lastPostmortem.ok) {
          if (byId("slaTargetInput")) { byId("slaTargetInput").value = String(state.lastPostmortem.slaTargetPct); }
          if (byId("slaConsumedInput")) { byId("slaConsumedInput").value = String(state.lastPostmortem.totalDowntimeMinutes); }
          runBudgetCalculation();
          switchMode("budget");
          showToast("Synced " + state.lastPostmortem.totalDowntimeMinutes + "m incident downtime into SLA Budget.");
        }
      });
    }

    if (byId("incFileInput")) {
      byId("incFileInput").addEventListener("change", function (ev) {
        var f = ev.target && ev.target.files ? ev.target.files[0] : null;
        if (!f || typeof FileReader === "undefined") { return; }
        var reader = new FileReader();
        reader.onload = function () {
          if (byId("incTimelineInput")) { byId("incTimelineInput").value = String(reader.result || ""); }
          runPostmortemGeneration();
        };
        reader.readAsText(f);
      });
    }

    if (byId("pmCopyBtn")) {
      byId("pmCopyBtn").addEventListener("click", function () {
        var el = byId("pmOutputArea");
        copyText(el ? el.value : "", "Blameless Postmortem Markdown");
      });
    }
    if (byId("pmDownloadBtn")) {
      byId("pmDownloadBtn").addEventListener("click", function () {
        var el = byId("pmOutputArea");
        if (!el || !el.value) { showToast("Generate a postmortem first."); return; }
        downloadFile(el.value, "POSTMORTEM.md", "text/markdown;charset=utf-8");
      });
    }

    if (byId("whPresetStatuspageBtn")) { byId("whPresetStatuspageBtn").addEventListener("click", function () { loadWebhookPreset("statuspage_summary"); }); }
    if (byId("whPresetSlackBtn")) { byId("whPresetSlackBtn").addEventListener("click", function () { loadWebhookPreset("slack_block_kit"); }); }
    if (byId("whPresetPagerdutyBtn")) { byId("whPresetPagerdutyBtn").addEventListener("click", function () { loadWebhookPreset("pagerduty_events_v2"); }); }
    if (byId("whPresetLeakyBtn")) { byId("whPresetLeakyBtn").addEventListener("click", function () { loadWebhookPreset("leaky_unhardened"); }); }
    if (byId("whRunBtn")) { byId("whRunBtn").addEventListener("click", runWebhookValidation); }
    if (byId("whClearBtn")) {
      byId("whClearBtn").addEventListener("click", function () {
        if (byId("whJsonInput")) { byId("whJsonInput").value = ""; }
        if (byId("whOutputArea")) { byId("whOutputArea").value = ""; }
        if (byId("whErrorAlert")) { byId("whErrorAlert").classList.add("hidden"); }
      });
    }

    if (byId("whFileInput")) {
      byId("whFileInput").addEventListener("change", function (ev) {
        var f = ev.target && ev.target.files ? ev.target.files[0] : null;
        if (!f || typeof FileReader === "undefined") { return; }
        var reader = new FileReader();
        reader.onload = function () {
          if (byId("whJsonInput")) { byId("whJsonInput").value = String(reader.result || ""); }
          runWebhookValidation();
        };
        reader.readAsText(f);
      });
    }

    if (byId("whOutputModeHardenedBtn")) {
      byId("whOutputModeHardenedBtn").addEventListener("click", function () { state.webhookOutputMode = "hardened"; renderWebhookOutput(); });
    }
    if (byId("whOutputModeReportBtn")) {
      byId("whOutputModeReportBtn").addEventListener("click", function () { state.webhookOutputMode = "report"; renderWebhookOutput(); });
    }
    if (byId("whCopyBtn")) {
      byId("whCopyBtn").addEventListener("click", function () {
        var el = byId("whOutputArea");
        copyText(el ? el.value : "", "Webhook audit deliverable");
      });
    }
    if (byId("whDownloadBtn")) {
      byId("whDownloadBtn").addEventListener("click", function () {
        var el = byId("whOutputArea");
        if (!el || !el.value) { showToast("Validate a webhook payload first."); return; }
        var isJson = state.webhookOutputMode === "hardened";
        downloadFile(el.value, isJson ? "webhook-hardened.json" : "webhook-audit-report.md", isJson ? "application/json;charset=utf-8" : "text/markdown;charset=utf-8");
      });
    }
    if (byId("whSendToPmBtn")) {
      byId("whSendToPmBtn").addEventListener("click", function () {
        if (!state.lastWebhook || !state.lastWebhook.ok) { runWebhookValidation(); }
        if (state.lastWebhook && state.lastWebhook.ok) {
          var n = state.lastWebhook.normalizedIncident;
          var startTs = n.timestamp;
          var startMs = Date.parse(startTs) || Date.now();
          var detectTs = new Date(startMs + 2 * 60000).toISOString();
          var resolveTs = new Date(startMs + 18 * 60000).toISOString();
          if (byId("incTitleInput")) { byId("incTitleInput").value = n.title; }
          if (byId("incServiceInput")) { byId("incServiceInput").value = n.service; }
          if (byId("incSeveritySelect")) { byId("incSeveritySelect").value = n.severity; }
          if (byId("incTimelineInput")) {
            byId("incTimelineInput").value = [
              new Date(startMs).toISOString() + " | START | Webhook Signal | " + n.title,
              detectTs + " | DETECT | Statuspage/Alert | Automated webhook event ingested (" + state.lastWebhook.format + ")",
              resolveTs + " | RESOLVE | SRE On-Call | Service stabilized (update timestamps with actual recovery UTC)"
            ].join("\n");
          }
          runPostmortemGeneration();
          switchMode("postmortem");
          showToast("Loaded normalized webhook incident into Postmortem Studio.");
        }
      });
    }
  }

  function init() {
    initTheme();
    bindEvents();
    var wb = byId("sreWorkbench");
    var defTab = wb && wb.getAttribute ? (wb.getAttribute("data-default-tab") || "budget") : "budget";
    switchMode(defTab);
    runBudgetCalculation();
    loadIncidentPreset("ai_gateway_rate_limit");
    loadWebhookPreset("statuspage_summary");
  }

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", init);
    } else {
      init();
    }
  }
})();
