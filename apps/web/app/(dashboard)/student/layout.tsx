import type { ReactNode } from 'react';
import { DashboardShell } from '@/components/dashboard/shell';
import { checkDashboard } from '@/lib/dashboard-access';

export default async function Layout({ children }: { children: ReactNode }) {
  const viewer = await checkDashboard('STUDENT');
  return (
    <DashboardShell role="STUDENT" initialViewer={viewer}>
      {children}
    </DashboardShell>
  );
}
