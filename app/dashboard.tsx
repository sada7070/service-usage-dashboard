"use client";

import { useEffect, useState } from "react";
import {
  Activity, ArrowDownToLine, CalendarDays, ChartNoAxesCombined,
  Check, ChevronDown, ChevronRight, CircleAlert, Database,
  DollarSign, Layers3, LayoutDashboard, RefreshCw, Server, ShieldCheck,
} from "lucide-react";
import {
  Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import { validateUsageFilters } from "@/lib/usage-data";
import type { UsageData, UsageFilters, UsageResponse } from "@/lib/usage-types";
import ServiceInsights from "./service-insights";

const integer = new Intl.NumberFormat("en-US");
const compact = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });
const dollars = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const percent = (value: number | null) => value === null ? "Unavailable" : `${value.toFixed(2)}%`;
const date = (value: string, year = false) => new Intl.DateTimeFormat("en-US", {
  month: "short", day: "numeric", ...(year ? { year: "numeric" } : {}), timeZone: "UTC",
}).format(new Date(`${value}T00:00:00Z`));

type ServiceSummary = UsageData["serviceSummaries"][number];
function health(row: ServiceSummary, sourceNotes: string[] = []) {
  const reasons = [...sourceNotes];
  const rate = row.errorRatePercent;
  const latency = row.latestP95Ms;
  if (rate !== null && rate >= 1) reasons.push(`Error rate ${percent(rate)} ≥ ${rate >= 5 ? 5 : 1}%`);
  if (latency !== null && latency >= 500) reasons.push(`Latest p95 ${integer.format(latency)} ms ≥ ${integer.format(latency >= 1000 ? 1000 : 500)} ms`);
  if (row.missingLatencyCount > 0) reasons.push(`${integer.format(row.missingLatencyCount)} records missing latency`);
  if (rate === null) reasons.push("No request volume to assess errors");
  const critical = (rate !== null && rate >= 5) || (latency !== null && latency >= 1000);
  if (critical) return { tone: "critical", label: "High priority", reasons, priority: 0 };
  if (reasons.length) return { tone: "warning", label: "Review needed", reasons, priority: 1 };
  if (latency === null) return { tone: "unknown", label: "Insufficient data", reasons: ["Latency unavailable"], priority: 2 };
  return { tone: "healthy", label: "Within thresholds", reasons: ["Below the configured review thresholds"], priority: 3 };
}

export default function Dashboard() {
  const [service, setService] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [appliedFilters, setAppliedFilters] = useState<UsageFilters>({});
  const [filterError, setFilterError] = useState<string | null>(null);
  const [services, setServices] = useState<string[]>([]);
  const [data, setData] = useState<UsageData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);
  const [loadedAt, setLoadedAt] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    let timedOut = false;
    const timeout = window.setTimeout(() => { timedOut = true; controller.abort(); }, 20000);
    async function load() {
      try {
        const params = new URLSearchParams();
        if (service) params.set("service", service);
        if (appliedFilters.from) params.set("from", appliedFilters.from);
        if (appliedFilters.to) params.set("to", appliedFilters.to);
        const query = params.size ? `?${params}` : "";
        const response = await fetch(`/api/usage${query}`, { signal: controller.signal, cache: "no-store" });
        const result = await response.json() as UsageResponse;
        if (!response.ok || result.error || !result.data) {
          throw new Error(result.error?.message || "The usage API returned an unexpected response.");
        }
        if (active) {
          setData(result.data);
          setServices(result.data.services);
          setLoadedAt(new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit" }).format(new Date()));
        }
      } catch (cause) {
        if (active && (!controller.signal.aborted || timedOut)) {
          setError(timedOut ? "The usage API took too long to respond. Please try again." : cause instanceof Error ? cause.message : "Unable to connect to the usage API.");
        }
      } finally {
        window.clearTimeout(timeout);
        if (active) setLoading(false);
      }
    }
    void load();
    return () => { active = false; window.clearTimeout(timeout); controller.abort(); };
  }, [service, revision, appliedFilters]);

  function reload() { setData(null); setError(null); setLoading(true); setRevision(value => value + 1); }
  function selectService(value: string) { setData(null); setError(null); setFilterError(null); setLoading(true); setService(value); }
  function clearFilters() {
    setFrom(""); setTo(""); setService(""); setFilterError(null);
    setData(null); setError(null); setLoading(true); setAppliedFilters({});
  }
  function applyFilters(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next = { ...(from ? { from } : {}), ...(to ? { to } : {}) };
    try { validateUsageFilters(next); }
    catch (cause) { setFilterError(cause instanceof Error ? cause.message : "Invalid filters."); return; }
    setFilterError(null); setData(null); setError(null); setLoading(true); setAppliedFilters(next);
  }
  const hasFilters = !!(service || appliedFilters.from || appliedFilters.to);
  const scopeLabel = service || "All services";
  const appliedDescription = [scopeLabel, appliedFilters.from ? `from ${appliedFilters.from}` : "", appliedFilters.to ? `through ${appliedFilters.to}` : ""].filter(Boolean).join(" · ");

  const serviceBySource = new Map(data?.records.map(row => [row.sourceIndex, row.service]));
  const sourceNotes = new Map<string, Set<string>>();
  for (const issue of data?.qualityIssues ?? []) {
    const label = serviceBySource.get(issue.sourceIndex);
    const note = issue.code === "service_label" ? "Service attribution requires review"
      : issue.code === "negative_cost" ? "Negative cost: verify credit or source data" : null;
    if (label && note) {
      if (!sourceNotes.has(label)) sourceNotes.set(label, new Set());
      sourceNotes.get(label)!.add(note);
    }
  }
  const statusFor = (row: ServiceSummary) => health(row, [...(sourceNotes.get(row.service) ?? [])]);
  const rows = data ? [...data.serviceSummaries].sort((a, b) => statusFor(a).priority - statusFor(b).priority || a.service.localeCompare(b.service)) : [];
  const attention = rows.filter(row => statusFor(row).priority < 3);
  const hasRecords = !!data && data.records.length > 0;
  const period = data?.dateRange ? `${date(data.dateRange.from, true)} – ${date(data.dateRange.to, true)}` : "Reporting period unavailable";

  return (
    <div className="dashboard-shell">
      <a className="skip-link" href="#overview">Skip to dashboard</a>
      <aside className="sidebar" aria-label="Workspace navigation">
        <a className="brand" href="#overview" aria-label="ServiceIQ overview"><span className="brand-mark"><Layers3 size={23} aria-hidden="true" /></span><span>Service<span className="brand-light">IQ</span></span></a>
        <div className="workspace-label">OPERATIONS WORKSPACE</div>
        <nav className="sidebar-nav">
          <a className="active" href="#overview"><LayoutDashboard size={18} aria-hidden="true" />Overview</a>
          <a href="#usage-trend"><ChartNoAxesCombined size={18} aria-hidden="true" />Usage trends</a>
          <a href="#services"><Server size={18} aria-hidden="true" />Services</a>
          <a href="#data-notes"><Database size={18} aria-hidden="true" />Data & methodology</a>
        </nav>
        <div className="sidebar-note"><ShieldCheck size={20} aria-hidden="true" /><strong>A clearer daily check-in</strong><p>Usage, reliability, and cost. One place to start your morning.</p></div>
        <div className="sidebar-footer"><span className="avatar">OP</span><div><strong>Operations</strong><span>Service health workspace</span></div></div>
      </aside>
      <main className="dashboard-main" id="overview">
        <header className="topbar"><div className="breadcrumb">Workspace <ChevronRight size={14} aria-hidden="true" /><span>Overview</span></div><span className="topbar-caption"><Activity size={15} aria-hidden="true" />Service operations</span></header>
        <div className="dashboard-content">
          <div className="page-header"><div><p className="eyebrow">YOUR DAILY OPERATIONS BRIEF</p><h1>Service overview</h1><p className="page-description">A clear view of usage, reliability, and where to focus next.</p></div><div className="period"><CalendarDays size={17} aria-hidden="true" /><div><span>Reporting period · UTC</span><strong>{loading ? "Loading reporting period…" : period}</strong></div></div></div>
          <div className="filter-toolbar"><div className="field"><label htmlFor="service-filter">Service</label><div className="select-wrap"><Server size={16} aria-hidden="true" /><select id="service-filter" value={service} onChange={event => selectService(event.target.value)} disabled={loading && services.length === 0}><option value="">All services</option>{services.map(name => <option key={name} value={name}>{name}</option>)}</select><ChevronDown size={15} aria-hidden="true" /></div></div><div className="toolbar-end"><span className="updated-label" aria-live="polite">{loading ? "Fetching usage data…" : error ? "Data unavailable" : loadedAt ? `Fetched at ${loadedAt} · local time` : ""}</span><button className="button" onClick={reload} disabled={loading}><RefreshCw size={15} aria-hidden="true" />Refresh</button></div></div>
          <form className="date-filter-form" onSubmit={applyFilters}>
            <div className="filter-input-field"><label htmlFor="date-from">From date (UTC)</label><input id="date-from" type="date" value={from} onChange={event => setFrom(event.target.value)} aria-describedby="applied-filter-description" /></div>
            <div className="filter-input-field"><label htmlFor="date-to">To date (UTC)</label><input id="date-to" type="date" value={to} onChange={event => setTo(event.target.value)} aria-describedby="applied-filter-description" /></div>
            <button className="button button-primary" type="submit">Apply filters</button>
            <button className="button" type="button" onClick={clearFilters}>Clear filters</button>
          </form>
          <p className="applied-filter-description" id="applied-filter-description">Applied: {appliedDescription}. Date bounds are inclusive; use Apply filters after editing dates.</p>
          {filterError ? <div className="filter-validation-error" role="alert">{filterError} Correct the dates and apply filters, or <button type="button" onClick={clearFilters}>clear filters</button>.</div> : null}
          <div aria-busy={loading} aria-live="polite">
            {filterError ? null : loading ? <><div className="metric-grid" role="status" aria-label="Loading dashboard"><span className="sr-only">Loading dashboard data…</span>{[0, 1, 2].map(key => <div className="metric-card skeleton" key={key}><div className="skeleton-label" /><div className="skeleton-value" /><div className="skeleton-label" /></div>)}</div><div className="panel state-panel"><Database size={30} aria-hidden="true" /><h2>Gathering your service data</h2><p>Loading metrics, daily usage, and service health.</p></div></> : error ? <div className="panel state-panel error-state" role="alert"><CircleAlert size={32} aria-hidden="true" /><h2>Unable to load the dashboard</h2><p>{error}</p><button className="button button-primary" onClick={reload}><RefreshCw size={16} aria-hidden="true" />Try again</button></div> : !hasRecords ? <div className="panel state-panel"><Database size={32} aria-hidden="true" /><h2>No usage data available</h2><p>{hasFilters ? "No records match the selected service and date range." : "Usage will appear here when records are available from the API."}</p>{hasFilters ? <button className="button" onClick={clearFilters}>Clear filters</button> : <button className="button" onClick={reload}>Refresh data</button>}</div> : data && <>
              <div className="metric-grid">
                <article className="metric-card"><div className="metric-top"><span className="metric-label">Total requests</span><span className="metric-icon"><ArrowDownToLine size={18} aria-hidden="true" /></span></div><p className="metric-value">{integer.format(data.summary.totalRequests)}</p><p className="metric-detail">Across {integer.format(rows.length)} {rows.length === 1 ? "service" : "services"} in the reporting period</p></article>
                <article className="metric-card"><div className="metric-top"><span className="metric-label">Error rate</span><span className="metric-icon"><Activity size={18} aria-hidden="true" /></span></div><p className="metric-value">{percent(data.summary.errorRatePercent)}</p><p className="metric-detail">{integer.format(data.summary.totalErrors)} errors · weighted by request volume</p></article>
                <article className="metric-card"><div className="metric-top"><span className="metric-label">Net usage cost</span><span className="metric-icon"><DollarSign size={18} aria-hidden="true" /></span></div><p className="metric-value">{dollars.format(data.summary.totalCostUsd)}</p><p className="metric-detail">Total for the period · includes signed credits</p></article>
              </div>
              <div className={`attention-banner ${attention.length ? "warning" : "healthy"}`}>{attention.length ? <CircleAlert size={20} aria-hidden="true" /> : <Check size={20} aria-hidden="true" />}<div><strong>{attention.length ? `${attention.length} ${attention.length === 1 ? "service needs" : "services need"} a closer look` : "All selected services are within review thresholds"}</strong><p>{attention.length ? "Review error rates, latency, and source-data flags in the service breakdown below." : "No selected service exceeds the error or latency review thresholds; no latency gaps were reported."}</p></div><a href="#services">Review services <ChevronRight size={15} aria-hidden="true" /></a></div>
              <ServiceInsights records={data.records} />
              <section className="panel chart-panel" id="usage-trend" aria-labelledby="trend-title"><div className="panel-header"><div><h2 id="trend-title">Usage trend</h2><p>Daily request volume · {scopeLabel}</p></div><span className="chart-legend"><span />Requests</span></div><div className="chart-container" role="img" aria-label={`Daily requests for ${scopeLabel}. Exact daily values are available in the expandable table below.`}><ResponsiveContainer width="100%" height="100%"><AreaChart data={data.daily} margin={{ top: 15, right: 12, bottom: 5, left: 4 }}><defs><linearGradient id="request-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#6366f1" stopOpacity={0.16} /><stop offset="100%" stopColor="#6366f1" stopOpacity={0.01} /></linearGradient></defs><CartesianGrid strokeDasharray="3 4" vertical={false} stroke="#e9ecf2" /><XAxis dataKey="date" tickFormatter={value => date(String(value))} tickLine={false} axisLine={false} tick={{ fill: "#747d90", fontSize: 11 }} minTickGap={35} tickMargin={12} /><YAxis tickFormatter={value => compact.format(Number(value))} tickLine={false} axisLine={false} tick={{ fill: "#747d90", fontSize: 11 }} width={60} /><Tooltip labelFormatter={label => date(String(label), true)} formatter={value => [integer.format(Number(value)), "Requests"]} contentStyle={{ border: "1px solid #e6e8ef", borderRadius: 8, fontSize: 12 }} /><Area type="linear" dataKey="totalRequests" name="Requests" stroke="#6366f1" strokeWidth={2.5} fill="url(#request-fill)" isAnimationActive={false} dot={data.daily.length === 1 ? { r: 4 } : false} /></AreaChart></ResponsiveContainer></div><details className="chart-data"><summary>View daily values</summary><div className="table-scroll"><table className="service-table"><caption className="sr-only">Daily request volume and error rate</caption><thead><tr><th scope="col">Date (UTC)</th><th scope="col">Requests</th><th scope="col">Error rate</th></tr></thead><tbody>{data.daily.map(day => <tr key={day.date}><th scope="row">{date(day.date, true)}</th><td>{integer.format(day.totalRequests)}</td><td>{percent(day.errorRatePercent)}</td></tr>)}</tbody></table></div></details></section>
              <section className="panel table-panel" id="services" aria-labelledby="services-title"><div className="panel-header"><div><h2 id="services-title">Service breakdown <span className="count-badge">{rows.length}</span></h2><p>Attention items first. Metrics reflect the selected reporting period.</p></div><a className="text-link" href="#data-notes">How health is assessed <CircleAlert size={14} aria-hidden="true" /></a></div><div className="table-scroll"><table className="service-table"><caption className="sr-only">Service usage, weighted error rate, latest available p95 latency, net cost, and review conditions</caption><thead><tr><th scope="col">Service</th><th scope="col">Requests</th><th scope="col">Error rate</th><th scope="col">Latest p95</th><th scope="col">Net cost</th><th scope="col">Review status</th></tr></thead><tbody>{rows.map(row => { const status = statusFor(row); return <tr key={row.service} className={`service-row ${status.tone}`}><th scope="row"><span className="service-name"><span className="service-icon"><Server size={16} aria-hidden="true" /></span>{row.service}</span></th><td className="mono">{integer.format(row.totalRequests)}</td><td className="mono">{percent(row.errorRatePercent)}<span className="cell-note">{integer.format(row.totalErrors)} errors</span></td><td className="mono">{row.latestP95Ms === null ? "Unavailable" : `${integer.format(row.latestP95Ms)} ms`}<span className="cell-note">{row.latestP95Date ? date(row.latestP95Date, true) : "No latency reported"}</span></td><td className="mono">{dollars.format(row.totalCostUsd)}</td><td><span className={`status-badge ${status.tone}`}><span className="status-dot" />{status.label}</span>{status.priority < 3 && <span className="status-reasons">{status.reasons.join(" · ")}</span>}</td></tr>; })}</tbody></table></div><div className="table-note"><CircleAlert size={14} aria-hidden="true" />Latest reported p95 is a service observation, not an aggregated percentile.</div></section>
              <details className="data-notes panel" id="data-notes"><summary><span><Database size={17} aria-hidden="true" />Data & methodology <span className="count-badge">{data.qualityIssues.length} notes</span></span><ChevronDown size={16} aria-hidden="true" /></summary><div className="data-notes-body"><h3>Transparent review thresholds</h3><p>Review needed: error rate ≥ 1%, latest available p95 ≥ 500 ms, missing latency, no requests, or source attribution/cost flags. High priority: error rate ≥ 5% or latest available p95 ≥ 1,000 ms. These are dashboard triage rules, not contractual SLOs. A status within thresholds does not establish live availability.</p><h3>Aggregation policy</h3><p>{data.aggregationPolicy}</p><p>The reporting period comes from the selected records; this dashboard does not imply real-time monitoring. Error rate is total errors divided by total requests. Missing values are shown as unavailable.</p>{data.qualityIssues.length > 0 && <><h3>Source data notes</h3><ul>{Array.from(new Set(data.qualityIssues.map(issue => issue.code))).map(code => <li key={code}><strong>{code.replaceAll("_", " ")}</strong>: {integer.format(data.qualityIssues.filter(issue => issue.code === code).length)} source records. {data.qualityIssues.find(issue => issue.code === code)?.message}</li>)}</ul></>}</div></details>
            </>}
          </div>
          <footer className="dashboard-footer"><span>ServiceIQ · Operations overview</span><span>Source: Usage API · Dates in UTC</span></footer>
        </div>
      </main>
    </div>
  );
}
