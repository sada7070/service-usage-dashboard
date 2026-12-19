import { aggregateUsage } from './usage-data';
import type { ProcessedRecord } from './usage-types';

type Window = { from: string; to: string };
export interface ServiceInsight {
  service: string;
  previousRatePercent: number;
  recentRatePercent: number;
  increasePercentagePoints: number;
  previousWindow: Window;
  recentWindow: Window;
  previousObservedDays: number;
  recentObservedDays: number;
}

function offset(date: string, days: number) {
  const value = new Date(`${date}T00:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

export function analyzeServiceInsights(records: ProcessedRecord[]) {
  const unique = records.filter(row => row.duplicateOf === null);
  const end = unique.reduce((latest, row) => row.date > latest ? row.date : latest, '');
  if (!end) return { insights: [] as ServiceInsight[], eligibleServiceCount: 0, insufficientServiceCount: 0, windows: null };
  const windows = {
    previous: { from: offset(end, -13), to: offset(end, -7) },
    recent: { from: offset(end, -6), to: end },
  };
  const insights: ServiceInsight[] = [];
  let eligibleServiceCount = 0;
  let insufficientServiceCount = 0;
  for (const service of new Set(unique.map(row => row.service))) {
    const rows = unique.filter(row => row.service === service);
    const previous = rows.filter(row => row.date >= windows.previous.from && row.date <= windows.previous.to);
    const recent = rows.filter(row => row.date >= windows.recent.from && row.date <= windows.recent.to);
    const previousObservedDays = new Set(previous.map(row => row.date)).size;
    const recentObservedDays = new Set(recent.map(row => row.date)).size;
    const previousRatePercent = aggregateUsage(previous).errorRatePercent;
    const recentRatePercent = aggregateUsage(recent).errorRatePercent;
    if (previousObservedDays < 3 || recentObservedDays < 3 || previousRatePercent === null || recentRatePercent === null) {
      insufficientServiceCount++;
      continue;
    }
    eligibleServiceCount++;
    const increasePercentagePoints = recentRatePercent - previousRatePercent;
    // Rates are derived floating-point values; keep exact threshold ties inclusive.
    const tolerance = 1e-12;
    if (increasePercentagePoints + tolerance < 0.5 || recentRatePercent + tolerance < previousRatePercent * 1.5) continue;
    insights.push({ service, previousRatePercent, recentRatePercent, increasePercentagePoints,
      previousWindow: windows.previous, recentWindow: windows.recent, previousObservedDays, recentObservedDays });
  }
  insights.sort((a, b) => b.increasePercentagePoints - a.increasePercentagePoints || a.service.localeCompare(b.service));
  return { insights, eligibleServiceCount, insufficientServiceCount, windows };
}

export function getServiceInsights(records: ProcessedRecord[]): ServiceInsight[] {
  return analyzeServiceInsights(records).insights;
}
