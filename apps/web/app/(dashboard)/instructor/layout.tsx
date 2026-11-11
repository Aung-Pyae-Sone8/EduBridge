import type { ReactNode } from 'react';
import { DashboardShell } from '@/components/dashboard/shell';
import { checkDashboard } from '@/lib/dashboard-access';

export default async function Layout({ children }: { children: ReactNode }) {
  const viewer = await checkDashboard('INSTRUCTOR');
  return (
    <DashboardShell role="INSTRUCTOR" initialViewer={viewer}>
      {children}
    </DashboardShell>
  );
}
