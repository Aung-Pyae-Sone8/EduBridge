import type { LearningMetrics } from '@/lib/management';

export function MetricGrid({
  values,
}: {
  values: { label: string; value: number | string }[];
}) {
  return (
    <dl
      className={
        values.length > 2
          ? 'grid grid-cols-2 gap-3 xl:grid-cols-3'
          : 'grid grid-cols-2 gap-3'
      }
    >
      {values.map(({ label, value }) => (
        <div
          key={label}
          className="min-w-0 rounded-lg border bg-background p-3 sm:p-4"
        >
          <dt className="text-sm text-muted-foreground">{label}</dt>
          <dd className="mt-2 break-words font-display text-2xl font-bold tabular-nums">
            {typeof value === 'number' ? value.toLocaleString() : value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

export function Metrics({
  metrics,
  summaryOnly = false,
}: {
  metrics: LearningMetrics;
  summaryOnly?: boolean;
}) {
  const enrollments = [
    { label: 'Enrollments', value: metrics.enrollments },
    {
      label: 'Completed enrollments',
      value: metrics.completedEnrollments,
    },
  ];
  if (summaryOnly) return <MetricGrid values={enrollments} />;

  return (
    <div className="space-y-4">
      <MetricGrid
        values={[
          ...enrollments,
          {
            label: 'Lessons completed',
            value: `${metrics.lessonsCompleted} / ${metrics.totalLessons}`,
          },
          {
            label: 'Learning hours',
            value: (metrics.secondsSpent / 3600).toFixed(1),
          },
          { label: 'Quiz attempts', value: metrics.attempts },
          {
            label: 'Average best quiz score',
            value:
              metrics.meanBestQuizPercent === null
                ? '—'
                : `${metrics.meanBestQuizPercent}%`,
          },
        ]}
      />
      <label className="block text-sm font-medium">
        Lesson completion · {metrics.completionPercent}%
        <progress
          className="mt-2 block w-full accent-primary"
          max={100}
          value={metrics.completionPercent}
        />
      </label>
    </div>
  );
}
