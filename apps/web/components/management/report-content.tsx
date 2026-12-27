'use client';

import { useManagementChange } from '@/lib/management';
import { Confirm } from './common';

export function ReportContent({
  viewerId,
  courseId,
  lessonId,
}: {
  viewerId: string;
  courseId: string;
  lessonId?: string;
}) {
  const report = useManagementChange(viewerId, []);
  const target = lessonId ? 'lesson' : 'course';
  if (report.isSuccess)
    return (
      <p role="status" className="text-sm text-muted-foreground">
        Your {target} report is on file.
      </p>
    );

  return (
    <Confirm
      label={`Report ${target}`}
      description={`Tell the moderation team what needs review in this ${target}.`}
      reason
      submit={(reason) =>
        report.mutateAsync({
          path: `/courses/${courseId}${lessonId ? `/lessons/${lessonId}` : ''}/reports`,
          method: 'POST',
          data: { reason },
        })
      }
    />
  );
}
