import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { DashboardView } from '@/components/dashboard/views';
import { dashboardLocation } from '@/lib/dashboard-sections';

type Props = { params: Promise<{ section?: string[] }> };
const role = 'INSTRUCTOR' as const;
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const location = dashboardLocation(role, (await params).section ?? []);
  return { title: location?.title ?? 'Page not found' };
}

export default async function Page({ params }: Props) {
  const location = dashboardLocation(role, (await params).section ?? []);
  if (!location) notFound();
  return (
    <DashboardView
      role={role}
      screen={location.screen}
      courseId={location.id}
      tab={location.tab}
    />
  );
}
