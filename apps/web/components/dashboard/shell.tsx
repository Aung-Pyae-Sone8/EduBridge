'use client';

import {
  Award,
  Bell,
  BookOpen,
  Flag,
  Folder,
  Plus,
  Shield,
  ClipboardCheck,
  ExternalLink,
  LayoutDashboard,
  Menu,
  Settings,
  UsersRound,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import {
  NotificationDropdown,
  ProfileDropdown,
  ThemeToggle,
  useRecentNotifications,
} from '@/components/site/account-controls';
import { Brand } from '@/components/site/brand';
import { Button } from '@/components/ui/button';
import {
  Modal,
  ModalContent,
  ModalDescription,
  ModalTitle,
  ModalTrigger,
} from '@/components/ui/dialog';
import { Breadcrumbs } from '@/components/ui/navigation';
import { ErrorState, Skeleton } from '@/components/ui/states';
import { errorMessage } from '@/lib/api';
import { dashboard, roles, type Role, type Viewer } from '@/lib/contracts';
import {
  activeSection,
  dashboardSections,
  type DashboardScreen,
} from '@/lib/dashboard-sections';
import { cn } from '@/lib/utils';
import { useViewer } from '@/lib/viewer';

const icons = {
  overview: LayoutDashboard,
  learning: BookOpen,
  notifications: Bell,
  certificates: Award,
  courses: BookOpen,
  reviews: ClipboardCheck,
  users: UsersRound,
  account: Settings,
  create: Plus,
  moderation: Shield,
  instructors: UsersRound,
  categories: Folder,
  reports: Flag,
} satisfies Record<DashboardScreen, typeof LayoutDashboard>;

export function Sidebar({
  role,
  close,
  unreadCount = 0,
}: {
  role: Role;
  close?: () => void;
  unreadCount?: number;
}) {
  const pathname = usePathname();
  const active = activeSection(role, pathname);
  return (
    <div className="flex h-full flex-col">
      <div className="mb-8 px-1">
        <Brand />
      </div>
      <p className="mb-2 px-2 text-xs font-semibold text-muted-foreground">
        {roles[role]} workspace
      </p>
      <nav aria-label={`${roles[role]} navigation`} className="grid gap-1">
        {dashboardSections[role].map((section) => {
          const Icon = icons[section.key];
          return (
            <Link
              key={section.key}
              href={dashboard(role) + section.path}
              onClick={close}
              aria-current={active?.key === section.key ? 'page' : undefined}
              className={cn(
                'flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground',
                active?.key === section.key &&
                  'bg-secondary font-semibold text-primary',
              )}
            >
              <Icon className="size-[18px] shrink-0" aria-hidden="true" />{' '}
              {section.title}
              {section.key === 'notifications' && unreadCount > 0 && (
                <span className="ml-auto inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-primary px-1.5 text-xs font-bold text-primary-foreground tabular-nums">
                  {unreadCount}
                  <span className="sr-only"> unread</span>
                </span>
              )}
            </Link>
          );
        })}
      </nav>
      <div className="mt-auto border-t pt-4">
        <Link
          href="/courses"
          onClick={close}
          className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <ExternalLink className="size-4" aria-hidden="true" /> Browse public
          courses
        </Link>
      </div>
    </div>
  );
}

export function DashboardShell({
  role,
  initialViewer,
  children,
}: {
  role: Role;
  initialViewer?: Viewer;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const session = useViewer(initialViewer);
  const [menu, setMenu] = useState(false);
  const viewer = session.data;
  const correct = viewer?.role.code === role;
  const { data: notifications } = useRecentNotifications(
    correct ? viewer : null,
    true,
  );
  const home = dashboard(role);
  useEffect(() => {
    if (!session.isSuccess) return;
    if (!viewer) router.replace(`/login?next=${encodeURIComponent(pathname)}`);
    else if (!correct) router.replace(dashboard(viewer.role.code));
  }, [correct, pathname, router, session.isSuccess, viewer]);
  if (session.isError)
    return (
      <main id="main-content" className="site-width py-14">
        <ErrorState
          title="Couldn’t check your session"
          description={errorMessage(session.error)}
          retry={() => void session.refetch()}
        />
      </main>
    );
  if (!viewer || !correct)
    return (
      <main id="main-content" className="site-width py-14" role="status">
        <span className="sr-only">Checking your session</span>
        <Skeleton className="mb-5 h-9 max-w-xs" />
        <Skeleton className="h-52" />
      </main>
    );
  const current = activeSection(role, pathname);
  const nested = current && pathname !== home + current.path;
  const crumbs =
    role === 'STUDENT' && pathname.startsWith('/student/learn/')
      ? [
          { label: 'Student dashboard', href: home },
          { label: 'My courses', href: '/student/learning' },
          { label: 'Learning workspace' },
        ]
      : current?.key === 'overview' || !current
        ? [{ label: `${roles[role]} dashboard` }]
        : [
            { label: `${roles[role]} dashboard`, href: home },
            {
              label: current.title,
              href: nested ? home + current.path : undefined,
            },
            ...(nested ? [{ label: 'Course details' }] : []),
          ];
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[236px_minmax(0,1fr)]">
      <aside className="sticky top-0 hidden h-dvh border-r bg-card px-4 py-5 lg:block">
        <Sidebar role={role} unreadCount={notifications?.unreadCount} />
      </aside>
      <div className="min-w-0">
        <header className="sticky top-0 z-20 border-b bg-card">
          <div className="mx-auto flex min-h-[68px] max-w-[1320px] items-center justify-between gap-3 px-4 sm:px-7 lg:px-9">
            <div className="flex min-w-0 items-center gap-3">
              <div className="lg:hidden">
                <Modal open={menu} onOpenChange={setMenu}>
                  <ModalTrigger asChild>
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      aria-label="Open sidebar"
                    >
                      <Menu aria-hidden="true" />
                    </Button>
                  </ModalTrigger>
                  <ModalContent className="top-0 left-0 flex h-dvh max-h-none w-[min(85vw,19rem)] translate-none flex-col rounded-none border-0 border-r px-5 pt-6">
                    <ModalTitle className="sr-only">
                      {roles[role]} navigation
                    </ModalTitle>
                    <ModalDescription className="sr-only">
                      Workspace pages and the public course catalog
                    </ModalDescription>
                    <Sidebar
                      role={role}
                      unreadCount={notifications?.unreadCount}
                      close={() => setMenu(false)}
                    />
                  </ModalContent>
                </Modal>
              </div>
              <Breadcrumbs items={crumbs} />
            </div>
            <div className="flex shrink-0 items-center gap-0.5 sm:gap-2">
              <ThemeToggle />
              <NotificationDropdown viewer={viewer} />
              <ProfileDropdown viewer={viewer} />
            </div>
          </div>
        </header>
        <main
          id="main-content"
          className="mx-auto min-h-[calc(100dvh-68px)] max-w-[1320px] px-4 py-7 sm:px-7 sm:py-9 lg:px-9"
        >
          {children}
        </main>
      </div>
    </div>
  );
}
