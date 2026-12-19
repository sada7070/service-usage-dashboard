# Service usage dashboard

An operations dashboard built with Next.js, React, TypeScript, and Recharts. It reads the bundled `service-usage.json` through `GET /api/usage`; no external backend or credentials are required.

## Run locally

```bash
npm ci
npm run dev
```

Open http://localhost:3000. For production, run `npm run build` followed by `npm start`.

## Checks

```bash
npm test
npx tsc --noEmit
npm run lint
npm run build
```

## API and calculations

`GET /api/usage` returns `{ data, error: null }`. `GET /api/usage?service=<exact label>` filters the records, metrics, daily series, service summaries, and quality notes. The `services` list remains complete so the selector can switch between services. Empty, repeated, and unknown service filters return a structured HTTP 400 error. Unprocessable source data returns a structured HTTP 500 error.

Optional `from` and `to` parameters select inclusive UTC dates in `YYYY-MM-DD` format. The date filters combine with the exact service dropdown and update every dashboard section together. Apply filters to submit a date selection; Clear filters restores the full dataset. Invalid dates, reversed ranges, and repeated filter parameters return HTTP 400. A valid date range with no matching service records returns an empty result.

The three summary metrics are total requests, request-weighted error rate (`total errors / total requests × 100`), and net USD usage cost. A zero-request error rate is unavailable, rather than zero. Exact duplicate observations remain in the records but contribute once to all aggregates. Costs retain their sign, including potential credits.

Missing latency remains null. The table shows the latest available p95 observation and its date for each service; it does not calculate a combined p95 across regions or dates. Invalid fields fail validation for the whole dataset rather than silently dropping records. Whitespace is trimmed with raw values retained. Service case variants remain separate and are flagged for attribution review.

## Review signals and limits

Review thresholds are error rate ≥ 1% or latest available p95 ≥ 500 ms; high priority starts at 5% or 1,000 ms. Missing latency, zero requests, suspicious service labels, and negative costs also trigger review. These are disclosed triage rules, not agreed service-level objectives. Source issues and aggregation policy are visible under Data & methodology.

The worsening-service insight compares request-weighted error rates over the latest seven calendar days in the selected records against the preceding seven days. It requires at least three observed service dates and positive request volume in each window. A service is flagged when its error rate rises by at least 0.5 percentage points and is at least 1.5 times the previous rate. Exact dates and before/after rates are shown; short or sparse selections report insufficient comparison data. Duplicates are excluded and missing dates are not filled with zeroes. These comparisons describe the selected historical data, not live availability.

The dashboard covers the dates present in the selected data, not live availability. It does not infer omitted records or calendar dates. Case variants and possible credits require human resolution; the application preserves and flags them. The service table scrolls horizontally on narrow screens. No authentication, external ingestion, or live monitoring is implemented.
