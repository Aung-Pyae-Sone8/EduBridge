import type { LearningMetrics, PlatformOverview } from '@/lib/management';

export function MetricGrid({
  values,
}: {
  values: { label: string; value: number | string }[];
}) {
  return (
    <dl className="grid grid-cols-2 gap-3 xl:grid-cols-3">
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

export function Metrics({ metrics }: { metrics: LearningMetrics }) {
  return (
    <div className="space-y-4">
      <MetricGrid
        values={[
          { label: 'Enrollments', value: metrics.enrollments },
          {
            label: 'Completed enrollments',
            value: metrics.completedEnrollments,
          },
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

export function ActivityChart({
  points,
}: {
  points: PlatformOverview['activity'];
}) {
  const peak = Math.max(
    1,
    ...points.flatMap((point) => [point.enrollments, point.lessonsCompleted]),
  );
  const values = ['enrollments', 'lessonsCompleted'] as const;
  return (
    <figure className="space-y-3">
      <figcaption className="font-semibold">
        Daily activity over the last 14 days (UTC)
      </figcaption>
      <div className="flex flex-wrap gap-4 text-xs">
        <span className="flex items-center gap-2">
          <span className="size-3 rounded-sm bg-primary" aria-hidden="true" />
          Enrollments
        </span>
        <span className="flex items-center gap-2">
          <span
            className="size-3 rounded-sm bg-foreground/50"
            aria-hidden="true"
          />
          Lessons completed
        </span>
      </div>
      <div className="flex h-40 gap-1 border-b sm:gap-2" aria-hidden="true">
        {points.map((point) => (
          <div
            key={point.day}
            className="flex min-w-0 flex-1 items-end justify-center gap-px"
            title={`${point.day}: ${point.enrollments} enrollments, ${point.lessonsCompleted} lessons completed`}
          >
            {values.map((metric) => (
              <div
                key={metric}
                className={`w-full max-w-5 rounded-t-sm ${metric === 'enrollments' ? 'bg-primary' : 'bg-foreground/50'}`}
                style={{ height: `${(point[metric] / peak) * 100}%` }}
              />
            ))}
          </div>
        ))}
      </div>
      {points.length > 0 && (
        <div
          className="flex justify-between text-xs text-muted-foreground"
          aria-hidden="true"
        >
          <span>{points[0]?.day}</span>
          <span>{points.at(-1)?.day}</span>
        </div>
      )}
      <details>
        <summary className="cursor-pointer text-sm font-medium text-primary">
          View activity data
        </summary>
        <table className="mt-2 w-full text-left text-sm">
          <thead>
            <tr>
              <th scope="col">Date</th>
              <th scope="col">Enrollments</th>
              <th scope="col">Lessons completed</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {points.map((point) => (
              <tr key={point.day}>
                <td className="py-1">{point.day}</td>
                <td>{point.enrollments}</td>
                <td>{point.lessonsCompleted}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
