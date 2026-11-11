import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { CourseDetails } from '@/components/site/course-detail';

export const metadata: Metadata = { title: 'Course details' };

export default async function CoursePage({
  params,
}: {
  params: Promise<{ courseId: string }>;
}) {
  const { courseId } = await params;
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      courseId,
    )
  )
    notFound();
  return <CourseDetails id={courseId} />;
}
