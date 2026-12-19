import { describe, expect, it } from 'vitest';
import { processUsage, validateUsageFilters } from './usage-data';
import type { UsageRecord } from './usage-types';

const observation = (date: string, service = 'alpha', overrides: Partial<UsageRecord> = {}): UsageRecord => ({
  date, service, region: 'region-a', requests: 100, errors: 2, p95_ms: 120, cost_usd: 1.25, ...overrides,
});

describe('date and service usage filters', () => {
  it('includes both date boundaries and updates every aggregate and the available latency', () => {
    const input = [observation('2026-10-01'), observation('2026-10-02'), observation('2026-10-03', 'alpha', { requests: 900, errors: 0, p95_ms: 200 }), observation('2026-10-04')];
    const data = processUsage(input, undefined, { from: '2026-10-02', to: '2026-10-03' });
    expect(data.records.map(row => row.sourceIndex)).toEqual([1, 2]);
    expect(data.dateRange).toEqual({ from: '2026-10-02', to: '2026-10-03' });
    expect(data.summary).toMatchObject({ totalRequests: 1000, totalErrors: 2, errorRatePercent: 0.2, totalCostUsd: 2.5 });
    expect(data.daily.map(day => day.totalRequests)).toEqual([100, 900]);
    expect(data.serviceSummaries).toHaveLength(1);
    expect(data.serviceSummaries[0]).toMatchObject({ totalRequests: 1000, latestP95Ms: 200, latestP95Date: '2026-10-03' });
    expect(processUsage(input, undefined, { from: '2026-10-03' }).summary.totalRequests).toBe(1000);
    expect(processUsage(input, undefined, { to: '2026-10-02' }).summary.totalRequests).toBe(200);
  });

  it('combines the exact service selector with dates and preserves the complete catalog', () => {
    const input = [observation('2026-10-01', 'Alpha-API'), observation('2026-10-02', 'alpha-api'), observation('2026-10-02', 'beta'), observation('2026-10-03', 'alpha-api')];
    const data = processUsage(input, 'alpha-api', { from: '2026-10-02', to: '2026-10-02' });
    expect(data.records.map(row => row.service)).toEqual(['alpha-api']);
    expect(data.services).toEqual(['Alpha-API', 'alpha-api', 'beta']);
    expect(data.summary.totalRequests).toBe(100);
    expect(data.records.map(row => row.sourceIndex)).toEqual([1]);
    expect(processUsage(input, 'Alpha-API', { from: '2026-10-02' }).records).toEqual([]);
  });

  it('preserves source indices and duplicate references while scoping quality notes', () => {
    const missing = observation('2026-10-02', 'alpha', { p95_ms: null });
    const input = [observation('2026-10-01', 'beta', { cost_usd: -1 }), missing, { ...missing }];
    const data = processUsage(input, 'alpha', { from: '2026-10-02', to: '2026-10-02' });
    expect(data.records.map(row => [row.sourceIndex, row.duplicateOf])).toEqual([[1, null], [2, 1]]);
    expect(data.summary).toMatchObject({ totalRequests: 100, totalCostUsd: 1.25, missingLatencyCount: 1 });
    expect(data.qualityIssues.some(issue => issue.code === 'negative_cost')).toBe(false);
    expect(data.qualityIssues.every(issue => [1, 2].includes(issue.sourceIndex))).toBe(true);
    expect(data.qualityIssues.filter(issue => issue.code === 'duplicate')).toHaveLength(1);
    expect(data.serviceSummaries[0].latestP95Ms).toBeNull();
  });

  it('returns a truly empty view when dates contain no matching observations', () => {
    const data = processUsage([observation('2026-10-01')], undefined, { from: '2026-11-01' });
    expect(data.records).toEqual([]);
    expect(data.daily).toEqual([]);
    expect(data.serviceSummaries).toEqual([]);
    expect(data.qualityIssues).toEqual([]);
    expect(data.dateRange).toBeNull();
    expect(data.services).toEqual(['alpha']);
    expect(data.summary).toMatchObject({ totalRequests: 0, errorRatePercent: null });
  });

  it.each([
    { from: '2026-02-30' }, { to: '2026-13-01' }, { from: '' },
    { to: '2026-1-01' }, { from: '2026-10-03', to: '2026-10-02' },
  ])('rejects invalid date filters before computing a misleading result: %j', filters => {
    expect(() => validateUsageFilters(filters)).toThrow();
    expect(() => processUsage([observation('2026-10-01')], undefined, filters)).toThrow();
  });
});
