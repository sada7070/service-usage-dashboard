import { describe, expect, it } from 'vitest';
import { processUsage } from './usage-data';
import { getServiceInsights } from './usage-insights';
import type { UsageRecord } from './usage-types';

const observation = (day: number, requests: number, errors: number, service = 'alpha'): UsageRecord => ({
  date: `2026-10-${String(day).padStart(2, '0')}`, service, region: 'region-a', requests, errors, p95_ms: 100, cost_usd: 1,
});
const rows = (previousErrors: number, recentErrors: number) => [
  ...[1, 4, 7].map(day => observation(day, 1000, previousErrors)),
  ...[8, 11, 14].map(day => observation(day, 1000, recentErrors)),
];

describe('evidence-backed service deterioration', () => {
  it('flags a worsening weighted error rate with exact UTC calendar comparison windows', () => {
    const insights = getServiceInsights(processUsage(rows(10, 30)).records);
    expect(insights).toHaveLength(1);
    expect(insights[0]).toMatchObject({
      service: 'alpha', previousRatePercent: 1, recentRatePercent: 3,
      increasePercentagePoints: 2, previousObservedDays: 3, recentObservedDays: 3,
      previousWindow: { from: '2026-10-01', to: '2026-10-07' },
      recentWindow: { from: '2026-10-08', to: '2026-10-14' },
    });
  });

  it('weights by request volume rather than averaging daily percentages', () => {
    // Previous weighted rate is 1%, recent weighted rate is 3.53%.
    // A naive mean of previous daily rates is 33.33%, which would hide deterioration.
    const input = [observation(1, 100, 100), observation(4, 4900, 0), observation(7, 5000, 0),
      observation(8, 9900, 353), observation(11, 50, 0), observation(14, 50, 0)];
    const [insight] = getServiceInsights(processUsage(input).records);
    expect(insight.previousRatePercent).toBe(1);
    expect(insight.recentRatePercent).toBeCloseTo(3.53);
    expect(insight.increasePercentagePoints).toBeCloseTo(2.53);
  });

  it('does not let an exact duplicate create a deterioration signal', () => {
    // Recent = 140/10000 = 1.4%, below the 0.5pp minimum increase.
    const input = [observation(1, 1000, 10), observation(4, 1000, 10), observation(7, 1000, 10),
      observation(8, 1000, 140), observation(11, 4000, 0), observation(14, 5000, 0)];
    expect(getServiceInsights(processUsage([...input, { ...input[3] }]).records)).toEqual([]);
  });

  it('requires both minimum percentage-point and relative deterioration thresholds', () => {
    expect(getServiceInsights(processUsage(rows(10, 15)).records)).toHaveLength(1); // exactly 0.5pp and 1.5x
    expect(getServiceInsights(processUsage(rows(10, 14)).records)).toEqual([]);
    expect(getServiceInsights(processUsage(rows(50, 60)).records)).toEqual([]); // +1pp but only 1.2x
    expect(getServiceInsights(processUsage(rows(30, 10)).records)).toEqual([]);
  });

  it('handles a zero baseline without dividing by zero or flagging trivial increases', () => {
    expect(getServiceInsights(processUsage(rows(0, 5)).records)).toHaveLength(1);
    expect(getServiceInsights(processUsage(rows(0, 4)).records)).toEqual([]);
    expect(getServiceInsights(processUsage(rows(0, 0)).records)).toEqual([]);
  });

  it('does not infer missing calendar observations or assess insufficient history', () => {
    const input = rows(10, 30).filter(row => row.date !== '2026-10-04');
    expect(getServiceInsights(processUsage(input).records)).toEqual([]);
    // Multiple regions on a single day still provide only one observed date.
    const oneDay = ['region-a', 'region-b', 'region-c'].map(region => ({ ...observation(1, 1000, 10), region }));
    expect(getServiceInsights(processUsage([...oneDay, ...rows(10, 30).filter(row => row.date >= '2026-10-08')]).records)).toEqual([]);
    expect(getServiceInsights([])).toEqual([]);
    expect(getServiceInsights(processUsage(rows(10, 30).map(row => ({ ...row, requests: 0, errors: 0 }))).records)).toEqual([]);
  });

  it('keeps services separate and respects the records selected by dashboard filters', () => {
    const input = [...rows(10, 30), ...rows(30, 10).map(row => ({ ...row, service: 'beta' }))];
    expect(getServiceInsights(processUsage(input).records).map(insight => insight.service)).toEqual(['alpha']);
    expect(getServiceInsights(processUsage(input, 'beta').records)).toEqual([]);
    expect(getServiceInsights(processUsage(input, 'alpha', { from: '2026-10-08' }).records)).toEqual([]);
  });
});
