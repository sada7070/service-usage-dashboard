# Service usage dashboard

A responsive operations dashboard for a daily review of service usage, errors, latency, and cost. Built with Next.js, React, TypeScript, and Recharts. The frontend and API run in the same application; no separate backend server, database, API keys, or environment variables are needed.

## Prerequisites

Before running the project:

- Install Node.js and npm. This project was verified with **Node.js 24.10.0 and npm 11.6.1**. The full toolchain, including ESLint, requires Node.js **20.19.x or later in the 20.x line, 22.13.x or later in the 22.x line, or 24+**.
- Clone or extract the project, and open a terminal in the directory containing `package.json` and `package-lock.json`.
- Make sure **`service-usage.json` is present in that same directory**. It is intentionally ignored by Git and must be supplied separately with the project handoff. A Git clone alone does not guarantee that this file is available. The application cannot compile without it.
- Allow internet access for the initial dependency installation. Next.js also downloads the configured Geist fonts during an uncached compilation/build.

Check your installed versions with `node --version` and `npm --version`.

## Start with one command

From the project root:

```bash
npm run setup
```

This installs the exact dependencies from `package-lock.json` using `npm ci`, then starts the development server. It works through npm on Windows, macOS, and Linux. If installation fails, the server does not start.

Open **http://localhost:3000**. If that port is already occupied, use the URL printed by Next.js in the terminal. Keep the terminal open while using the dashboard; press **Ctrl+C** to stop it.

The setup command reinstalls dependencies each time. For subsequent development sessions, use:

```bash
npm run dev
```

To choose another port after installation:

```bash
npm run dev -- --port 3002
```

## Using the dashboard

- The **service dropdown** filters immediately. Labels come from the dataset, including any case variants flagged for review.
- Set **From date** and/or **To date**, then click **Apply filters**. Dates are inclusive and interpreted in UTC; either bound can be left empty.
- Date filters combine with the selected service. Editing a date does not change the data until you apply it; the applied-filter description identifies the current selection.
- **Clear filters** resets the dates and service selection. **Refresh** reloads the current selection from the API.
- Cards, reporting dates, usage chart, service table, data-quality notes, and worsening-service insights use the same selected records.
- Expand **View daily values** for the chart's exact numbers, **How changes are identified** for trend rules, or **Data & methodology** for processing assumptions.
- Invalid ranges show a validation message. Empty results can be cleared, and API failures provide a retry action. The service table scrolls horizontally on narrow screens.

## Commands and verification

| Command | Purpose |
| --- | --- |
| `npm run setup` | Install locked dependencies and start development |
| `npm run dev` | Start development after dependencies are installed |
| `npm test` | Run the Vitest data-processing and insight tests once |
| `npx tsc --noEmit` | Check TypeScript without emitting application files |
| `npm run lint` | Run ESLint |
| `npm run build` | Compile and type-check the production application |
| `npm start` | Serve an existing production build |

The test suite covers duplicate exclusion, missing latency, invalid records, weighted error rates, signed costs, exact service labels, date boundaries, empty selections, source-index preservation, and worsening-service comparisons. Tests use local data and require no external API.

For a production preview, after installing dependencies:

```bash
npm run build && npm start
```

Run that command in Bash, Command Prompt, or PowerShell 7+. On Windows PowerShell 5.1, run `npm run build` and, only if it succeeds, `npm start` separately. Production startup defaults to port 3000; use `npm start -- --port 3002` to choose another port. Rebuild and restart the production server after changing source code or the dataset.

## Data file and processing policy

`service-usage.json` must contain a JSON array of observations with these fields:

| Field | Expected value |
| --- | --- |
| `date` | Valid calendar date in `YYYY-MM-DD` format |
| `service` | Non-empty service label |
| `region` | Non-empty region label |
| `requests` | Non-negative safe integer |
| `errors` | Non-negative safe integer, no greater than `requests` |
| `p95_ms` | Non-negative finite number, or `null` if unavailable |
| `cost_usd` | Finite number; negative values are preserved and flagged |

The data is imported by the API from this file. Development normally reloads changes; restart the development server if a dataset edit is not reflected. Production always needs a new build.

The three summary metrics are total requests, request-weighted error rate (`total errors / total requests × 100`), and net USD usage cost. A zero-request error rate is unavailable rather than zero. Costs retain their sign, including possible credits.

Exact duplicate observations remain in the returned records but contribute once to every aggregate. Original source indices and raw values are preserved. Missing latency stays `null`; it is not replaced with zero. The table shows the latest available p95 observation and its date for each service, rather than a combined percentile across regions or dates.

Invalid records reject the whole dataset rather than silently disappearing. Surrounding whitespace is trimmed with the original values retained. Service case variants remain separate and are flagged for attribution review. Possible credits and attribution issues require human resolution.

## API

The API is available on the same origin as the dashboard:

```text
GET /api/usage
GET /api/usage?service=<exact-service-label>
GET /api/usage?from=2026-10-01&to=2026-10-30
GET /api/usage?service=<exact-service-label>&from=2026-10-01&to=2026-10-30
```

Use an exact label returned in the `services` array, and URL-encode it when constructing requests. `service`, `from`, and `to` can be combined. Date parameters use inclusive UTC calendar dates; open-ended ranges are supported. The example dates above illustrate the format—use dates present in your supplied dataset.

Successful responses have the shape `{ data, error: null }`. `data` contains:

- `records`: selected observations with provenance and duplicate references.
- `services`: the full service catalog, retained so the dropdown can switch services even when a selection has no records.
- `dateRange`: actual first/last dates in the selected observations, or `null` for an empty selection.
- `summary`, `daily`, and `serviceSummaries`: metrics for the selection and its daily/service breakdowns.
- `qualityIssues` and `aggregationPolicy`: selected source-data issues and the processing explanation.

A valid selection with no matches returns HTTP 200 with empty records and breakdowns. Empty, repeated, or unknown service filters, invalid dates, reversed ranges, and repeated date parameters return HTTP 400. Invalid source records return HTTP 500. Error responses have the shape `{ data: null, error: { code, message } }`. Unsupported methods such as POST return HTTP 405.

## Health and worsening-service signals

Service review thresholds are error rate ≥ 1% or latest available p95 ≥ 500 ms; high priority starts at 5% or 1,000 ms. Missing latency, zero requests, suspicious service labels, and negative costs also trigger review. These are disclosed triage rules, not agreed service-level objectives.

The worsening-service insight compares request-weighted error rates over the latest seven calendar days in the selected records against the preceding seven days. It requires at least three observed service dates and positive request volume in each window. A service is flagged when its error rate rises by at least 0.5 percentage points and is at least 1.5 times the previous rate. Exact dates and before/after rates are shown; short or sparse selections report insufficient comparison data. Duplicates are excluded and missing dates are not filled with zeroes.

The dashboard describes the selected historical data, not live availability. It does not infer omitted records or calendar dates. Authentication, external ingestion, and live monitoring are outside this application's scope.

## Project structure

```text
app/
  page.tsx                     Dashboard entry point
  dashboard.tsx                Filters, API fetching, cards, chart, and table
  service-insights.tsx         Worsening-service messages and explanations
  globals.css                  Shared dashboard styles
  api/usage/route.ts           Usage API handler
lib/
  usage-types.ts               Shared data and response types
  usage-data.ts                Validation, date filtering, and aggregation
  usage-insights.ts            Historical deterioration comparisons
  *.test.ts                    Vitest regression coverage
service-usage.json             Required local dataset; ignored by Git
package-lock.json             Locked dependency versions
next.config.ts                Next.js and Turbopack configuration
```

## Troubleshooting

| Problem | Action |
| --- | --- |
| Missing `service-usage.json` import | Obtain the supplied dataset and place it beside `package.json`; an empty or invented replacement does not reproduce the assessment data. |
| Installation or engine error | Check Node/npm versions and registry/network access. Keep the committed lockfile; use `npm ci` rather than updating dependencies to bypass the error. |
| Font download failure | Allow access to the configured Google Fonts downloads, then retry compilation/build. |
| Port already in use | Use the development URL printed in the terminal or choose another port with the commands above. Production requires an available port. |
| Another development server is running | Use the existing server or stop it with Ctrl+C before starting another instance in the same project. |
| Empty dashboard | Clear filters and check that the dataset includes the selected service and dates. |
| API data error | Check the dataset against the field rules above; inspect the server terminal for the validation failure. |
| Production shows old data | Run `npm run build` again and restart `npm start`. Refreshing the browser alone does not rebuild imported data. |
| Restricted environment blocks startup/build | Next.js needs permission to bind its server port and launch build subprocesses. The configured Turbopack worker-thread loader strategy avoids an additional loader socket requirement, but does not eliminate all environment restrictions. |

For a third-party handoff, include the source files, `package.json`, `package-lock.json`, and the separately supplied `service-usage.json`. Do not include `.aws`, credentials, private keys, `.env` files, `node_modules`, or `.next` build artifacts.

## Future improvements

- Fix the top-left logo navigation, update sidebar highlighting when sections change, and make breadcrumb navigation functional.
- Preserve selected services and dates when refreshing the page or sharing links.
- Improve handling and reporting of missing, invalid, and inconsistent service data.
- Deploy the application to a hosted environment with automated deployment.
