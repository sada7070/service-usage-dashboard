import type { ProcessedRecord, QualityIssue, UsageData, UsageFilters, UsageMetrics, UsageRecord } from './usage-types';

function isRecord(value: unknown): value is UsageRecord {
  if (!value || typeof value !== 'object') return false;
  const r = value as Record<string, unknown>;
  const count = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;
  return typeof r.date === 'string'
    && /^\d{4}-\d{2}-\d{2}$/.test(r.date)
    && Number.isFinite(Date.parse(r.date))
    && new Date(r.date).toISOString().slice(0, 10) === r.date
    && typeof r.service === 'string' && r.service.trim().length > 0
    && typeof r.region === 'string' && r.region.trim().length > 0
    && count(r.requests) && count(r.errors) && r.errors <= r.requests
    && (r.p95_ms === null || (typeof r.p95_ms === 'number' && Number.isFinite(r.p95_ms) && r.p95_ms >= 0))
    && typeof r.cost_usd === 'number' && Number.isFinite(r.cost_usd);
}

export function aggregateUsage(records: ProcessedRecord[]): UsageMetrics {
  const unique = records.filter(r => r.duplicateOf === null);
  const totalRequests = unique.reduce((sum, r) => sum + r.requests, 0);
  const totalErrors = unique.reduce((sum, r) => sum + r.errors, 0);
  return {
    totalRequests,
    totalErrors,
    errorRatePercent: totalRequests === 0 ? null : totalErrors / totalRequests * 100,
    totalCostUsd: Math.round(unique.reduce((sum, r) => sum + r.cost_usd, 0) * 100) / 100,
    missingLatencyCount: unique.filter(r => r.p95_ms === null).length,
  };
}

export function validateUsageFilters(filters: UsageFilters): void {
  for (const key of ['from', 'to'] as const) {
    const value = filters[key];
    if (value !== undefined && (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)
      || !Number.isFinite(Date.parse(value)) || new Date(value).toISOString().slice(0, 10) !== value)) {
      throw new Error(`Provide a valid ${key} date in YYYY-MM-DD format.`);
    }
  }
  if (filters.from && filters.to && filters.from > filters.to) throw new Error('Start date must be on or before end date.');
}

export function processUsage(input: unknown, service?: string, filters: UsageFilters = {}): UsageData {
  validateUsageFilters(filters);
  if (!Array.isArray(input)) throw new Error('Usage dataset must be an array.');
  const qualityIssues: QualityIssue[] = [];
  const seen = new Map<string, number>();
  const allRecords: ProcessedRecord[] = input.map((value: unknown, sourceIndex) => {
    if (!isRecord(value)) throw new Error(`Invalid usage record at index ${sourceIndex}.`);
    // Trim whitespace only. Case variants may represent incorrect attribution, not aliases.
    const row = { ...value, service: value.service.trim(), region: value.region.trim() };
    const flag = (code: QualityIssue['code'], message: string) => qualityIssues.push({ sourceIndex, code, message });
    if (row.service !== value.service || row.region !== value.region) flag('normalized_text', 'Surrounding whitespace trimmed; original values retained in raw.');
    const key = JSON.stringify([row.date, row.service, row.region, row.requests, row.errors, row.p95_ms, row.cost_usd]);
    const duplicateOf = seen.get(key) ?? null;
    if (duplicateOf !== null) flag('duplicate', `Exact duplicate of source index ${duplicateOf}; retained but excluded from aggregates.`);
    else seen.set(key, sourceIndex);
    if (row.p95_ms === null) flag('missing_latency', 'Latency unavailable; not imputed.');
    if (row.cost_usd < 0) flag('negative_cost', 'Possible credit or data error; signed value retained in net cost totals.');
    if (row.service !== row.service.toLowerCase()) flag('service_label', 'Non-lowercase service label retained separately; attribution requires review.');
    return { ...row, sourceIndex, raw: { ...value }, duplicateOf };
  });
  const services = [...new Set(allRecords.map(r => r.service))].sort();
  const records = allRecords.filter(r => (service === undefined || r.service === service)
    && (!filters.from || r.date >= filters.from) && (!filters.to || r.date <= filters.to))
    .sort((a, b) => a.date.localeCompare(b.date) || a.service.localeCompare(b.service) || a.sourceIndex - b.sourceIndex);
  const dates = [...new Set(records.map(r => r.date))].sort();
  const serviceSummaries = [...new Set(records.map(r => r.service))].sort().map(s => {
    const rows = records.filter(r => r.service === s);
    const latest = rows.filter(r => r.p95_ms !== null && r.duplicateOf === null).at(-1);
    return { service: s, ...aggregateUsage(rows), latestP95Ms: latest?.p95_ms ?? null, latestP95Date: latest?.date ?? null };
  });
  const selectedIndices = new Set(records.map(r => r.sourceIndex));
  return {
    records,
    services,
    dateRange: dates.length ? { from: dates[0], to: dates[dates.length - 1] } : null,
    summary: aggregateUsage(records),
    daily: dates.map(date => ({ date, ...aggregateUsage(records.filter(r => r.date === date)) })),
    serviceSummaries,
    qualityIssues: qualityIssues.filter(issue => selectedIndices.has(issue.sourceIndex)),
    aggregationPolicy: 'Exact duplicates retained in records and counted once in aggregates. Negative costs retained as signed net cost. Missing latency is not imputed. Latest available p95 is per service; no combined p95 is calculated. Service case variants are not merged.',
  };
}
