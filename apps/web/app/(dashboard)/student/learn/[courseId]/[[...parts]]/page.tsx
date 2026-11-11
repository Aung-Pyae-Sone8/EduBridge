import { notFound } from 'next/navigation';
import { Workspace, type WorkspaceRoute } from '@/components/student/workspace';
import { studentId } from '@/lib/student';

export const metadata = { title: 'Learning workspace' };
type Props = { params: Promise<{ courseId: string; parts?: string[] }> };

export default async function Page({ params }: Props) {
  const { courseId, parts = [] } = await params;
  if (!studentId.safeParse(courseId).success) notFound();
  let route: WorkspaceRoute = { kind: 'home' };
  if (parts.length) {
    const [kind, id, attemptId] = parts;
    if (!id || !studentId.safeParse(id).success) notFound();
    if ((kind === 'lesson' || kind === 'assignment') && parts.length === 2)
      route = { kind, id };
    else if (
      kind === 'quiz' &&
      (parts.length === 2 ||
        (parts.length === 3 && studentId.safeParse(attemptId).success))
    )
      route = { kind, id, attemptId };
    else notFound();
  }
  return <Workspace courseId={courseId} route={route} />;
}
