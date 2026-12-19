import { describe, expect, it } from 'vitest';
import usage from '../service-usage.json';
import { processUsage } from './usage-data';
import type { UsageRecord } from './usage-types';

const record: UsageRecord = {
  date: '2026-10-01', service: 'example', region: 'region-a',
  requests: 100, errors: 2, p95_ms: 120, cost_usd: 1.25,
};

describe('usage processing', () => {
  it('preserves all source data while exposing known quality issues', () => {
    const before = JSON.stringify(usage);
    const data = processUsage(usage);
    expect(data.records).toHaveLength(241);
    expect(data.services).toHaveLength(9);
    expect(data.daily).toHaveLength(30);
    expect(data.qualityIssues.filter(i => i.code === 'duplicate')).toHaveLength(1);
    expect(data.qualityIssues.filter(i => i.code === 'missing_latency')).toHaveLength(2);
    expect(data.qualityIssues.filter(i => i.code === 'negative_cost')).toHaveLength(1);
    expect(data.qualityIssues.filter(i => i.code === 'service_label')).toHaveLength(1);
    expect(JSON.stringify(usage)).toBe(before);
  });
  it('counts identical duplicates once and weights error rate by requests', () => {
    const a = { ...usage[0], requests: 100, errors: 10, cost_usd: 10 };
    const b = { ...usage[1], requests: 900, errors: 0, cost_usd: -2 };
    const data = processUsage([a, a, b]);
    expect(data.summary.totalRequests).toBe(1000);
    expect(data.summary.errorRatePercent).toBe(1);
    expect(data.summary.totalCostUsd).toBe(8);
  });
  it('filters exact service labels and exposes latest available latency', () => {
    const data = processUsage(usage, 'search');
    expect(data.records).toHaveLength(30);
    expect(data.records.every(r => r.service === 'search')).toBe(true);
    expect(data.serviceSummaries[0].latestP95Ms).toBe(1389);
    expect(processUsage(usage, 'Payments-API').records).toHaveLength(1);
    expect(processUsage(usage, 'payments-api').records).toHaveLength(31);
  });
  it('rejects invalid data instead of silently omitting rows', () => {
    expect(() => processUsage([ { ...usage[0], errors: -1 } ])).toThrow();
    expect(() => processUsage([ { ...usage[0], date: '2026-02-30' } ])).toThrow();
    expect(() => processUsage({})).toThrow();
    expect(processUsage([]).summary.errorRatePercent).toBeNull();
  });

  it('does not double-count a duplicate with missing latency or invent a zero p95', () => {
    const missing = { ...record, date: '2026-10-02', p95_ms: null };
    // Deliberately out of date order: the last source row is not the latest date.
    const data = processUsage([missing, { ...missing }, record]);
    expect(data.records).toHaveLength(3);
    expect(data.summary).toMatchObject({
      totalRequests: 200, totalErrors: 4, errorRatePercent: 2,
      totalCostUsd: 2.5, missingLatencyCount: 1,
    });
    expect(data.serviceSummaries[0]).toMatchObject({
      latestP95Ms: 120, latestP95Date: '2026-10-01', missingLatencyCount: 1,
    });
    expect(data.records.filter(row => row.duplicateOf !== null)).toHaveLength(1);
    expect(data.daily.find(day => day.date === '2026-10-02')?.totalRequests).toBe(100);
    expect(processUsage([missing]).serviceSummaries[0].latestP95Ms).toBeNull();
  });

  it('retains suspicious labels and signed credits, and scopes quality notes to the filter', () => {
    const suspect = { ...record, service: ' Example ', region: ' region-a ', cost_usd: -0.25 };
    const data = processUsage([record, suspect], 'Example');
    expect(data.services).toEqual(['Example', 'example']);
    expect(data.records).toHaveLength(1);
    expect(data.records[0].raw).toEqual(suspect);
    expect(data.summary.totalCostUsd).toBe(-0.25);
    expect(data.qualityIssues.map(issue => issue.code).sort()).toEqual([
      'negative_cost', 'normalized_text', 'service_label',
    ]);
    expect(processUsage([record, suspect], 'example').qualityIssues).toEqual([]);
  });

  it.each([
    { requests: -1 }, { requests: 1.5 }, { errors: 101 },
    { p95_ms: -1 }, { p95_ms: undefined }, { cost_usd: NaN },
    { date: '2026-02-30' }, { date: '' }, { service: ' ' }, { region: '' },
  ])('rejects invalid fields without silently polluting aggregates: %j', invalid => {
    expect(() => processUsage([record, { ...record, ...invalid }])).toThrow('Invalid usage record at index 1.');
  });
});
