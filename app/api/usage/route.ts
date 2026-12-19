import usage from '@/service-usage.json';
import { processUsage } from '@/lib/usage-data';
import type { UsageResponse } from '@/lib/usage-types';

export function GET(request: Request): Response {
  const params = new URL(request.url).searchParams;
  const filters = params.getAll('service');
  const service = filters[0]?.trim();
  if (filters.length > 1 || (filters.length === 1 && !service)) {
    return Response.json({ data: null, error: { code: 'INVALID_SERVICE', message: 'Provide a single non-empty service parameter.' } } satisfies UsageResponse, { status: 400 });
  }
  try {
    const data = processUsage(usage, service);
    if (service !== undefined && !data.services.includes(service)) {
      return Response.json({ data: null, error: { code: 'UNKNOWN_SERVICE', message: 'Unknown service. Use an exact label from the services list returned by /api/usage.' } } satisfies UsageResponse, { status: 400 });
    }
    return Response.json({ data, error: null } satisfies UsageResponse);
  } catch (error) {
    console.error('Unable to process usage data:', error);
    return Response.json({ data: null, error: { code: 'DATA_ERROR', message: 'Unable to load usage data.' } } satisfies UsageResponse, { status: 500 });
  }
}
