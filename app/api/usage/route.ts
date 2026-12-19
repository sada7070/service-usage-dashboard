import usage from '@/service-usage.json';
import { processUsage, validateUsageFilters } from '@/lib/usage-data';
import type { UsageFilters, UsageResponse } from '@/lib/usage-types';

export function GET(request: Request): Response {
  const params = new URL(request.url).searchParams;
  const filters = params.getAll('service');
  const service = filters[0]?.trim();
  if (filters.length > 1 || (filters.length === 1 && !service)) {
    return Response.json({ data: null, error: { code: 'INVALID_SERVICE', message: 'Provide a single non-empty service parameter.' } } satisfies UsageResponse, { status: 400 });
  }
  const options: UsageFilters = {};
  for (const key of ['from', 'to'] as const) {
    const values = params.getAll(key);
    if (values.length > 1) return Response.json({ data: null, error: { code: 'INVALID_FILTER', message: `Provide a single ${key} parameter.` } } satisfies UsageResponse, { status: 400 });
    if (values.length) options[key] = values[0];
  }
  try {
    validateUsageFilters(options);
  } catch (error) {
    return Response.json({ data: null, error: { code: 'INVALID_FILTER', message: error instanceof Error ? error.message : 'Invalid filters.' } } satisfies UsageResponse, { status: 400 });
  }
  try {
    const data = processUsage(usage, service, options);
    if (service !== undefined && !data.services.includes(service)) {
      return Response.json({ data: null, error: { code: 'UNKNOWN_SERVICE', message: 'Unknown service. Use an exact label from the services list returned by /api/usage.' } } satisfies UsageResponse, { status: 400 });
    }
    return Response.json({ data, error: null } satisfies UsageResponse);
  } catch (error) {
    console.error('Unable to process usage data:', error);
    return Response.json({ data: null, error: { code: 'DATA_ERROR', message: 'Unable to load usage data.' } } satisfies UsageResponse, { status: 500 });
  }
}
