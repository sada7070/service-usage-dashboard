import { TrendingUp } from 'lucide-react';
import { analyzeServiceInsights } from '@/lib/usage-insights';
import type { ProcessedRecord } from '@/lib/usage-types';
import styles from './service-insights.module.css';

const formatDate = (value: string) => new Intl.DateTimeFormat('en-US', {
  month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC',
}).format(new Date(`${value}T00:00:00Z`));

export default function ServiceInsights({ records }: { records: ProcessedRecord[] }) {
  const { insights, eligibleServiceCount, insufficientServiceCount, windows } = analyzeServiceInsights(records);
  return (
    <section className={styles.panel} aria-labelledby="insights-title">
      <div className={styles.heading}><TrendingUp size={18} aria-hidden="true" /><h2 id="insights-title">Changes worth reviewing</h2></div>
      {windows && <p className={styles.period}>Previous: {formatDate(windows.previous.from)} – {formatDate(windows.previous.to)} · Recent: {formatDate(windows.recent.from)} – {formatDate(windows.recent.to)} (UTC)</p>}
      {insights.length > 0 ? <ul className={styles.list}>{insights.map(insight => (
        <li key={insight.service}>
          <strong>{insight.service}: error rate is rising</strong>
          <p>{insight.previousRatePercent.toFixed(2)}% → {insight.recentRatePercent.toFixed(2)}% <span>(+{insight.increasePercentagePoints.toFixed(2)} percentage points)</span></p>
          <small>{insight.previousObservedDays} observed days in the previous window; {insight.recentObservedDays} in the recent window.</small>
        </li>
      ))}</ul> : <p className={styles.empty}>{eligibleServiceCount > 0 ? `No qualifying error-rate increase among ${eligibleServiceCount} comparable ${eligibleServiceCount === 1 ? 'service' : 'services'}.` : 'Not enough comparable history to assess error-rate changes.'}</p>}
      {insufficientServiceCount > 0 && <p className={styles.note}>{insufficientServiceCount} {insufficientServiceCount === 1 ? 'service lacks' : 'services lack'} enough observed days or request volume for comparison.</p>}
      <details className={styles.method}><summary>How changes are identified</summary><p>We compare the latest 7 calendar days in the selected data with the preceding 7. A service needs at least 3 observed dates and positive total request volume in each window. A flag requires a request-weighted error-rate increase of at least 0.5 percentage points and at least 1.5× the previous rate. From a zero baseline, the recent rate must reach 0.5%. Exact duplicates are excluded; omitted dates are not filled. These are review signals, not incident diagnoses or live availability checks.</p></details>
    </section>
  );
}
