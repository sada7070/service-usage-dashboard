export interface UsageFilters {
  from?: string;
  to?: string;
}

export interface UsageRecord {
  date: string;
  service: string;
  region: string;
  requests: number;
  errors: number;
  p95_ms: number | null;
  cost_usd: number;
}

export interface ProcessedRecord extends UsageRecord {
  sourceIndex: number;
  raw: UsageRecord;
  duplicateOf: number | null;
}

export interface QualityIssue {
  sourceIndex: number;
  code: 'duplicate' | 'missing_latency' | 'negative_cost' | 'service_label' | 'normalized_text' | 'missing_date';
  message: string;
}

export interface UsageMetrics {
  totalRequests: number;
  totalErrors: number;
  errorRatePercent: number | null;
  totalCostUsd: number;
  missingLatencyCount: number;
}

export interface UsageData {
  records: ProcessedRecord[];
  services: string[];
  dateRange: { from: string; to: string } | null;
  summary: UsageMetrics;
  daily: (UsageMetrics & { date: string })[];
  serviceSummaries: (UsageMetrics & {
    service: string;
    latestP95Ms: number | null;
    latestP95Date: string | null;
  })[];
  qualityIssues: QualityIssue[];
  aggregationPolicy: string;
}

export type UsageResponse =
  | { data: UsageData; error: null }
  | { data: null; error: { code: string; message: string } };
