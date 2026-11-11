import type { ReactNode } from 'react';
import { DashboardShell } from '@/components/dashboard/shell';
import { checkDashboard } from '@/lib/dashboard-access';

export default async function Layout({ children }: { children: ReactNode }) {
  const viewer = await checkDashboard('ADMIN');
  return (
    <DashboardShell role="ADMIN" initialViewer={viewer}>
      {children}
    </DashboardShell>
  );
}
