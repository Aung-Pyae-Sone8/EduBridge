'use client';

import {
  Bell,
  LayoutDashboard,
  LogOut,
  Moon,
  Settings,
  Sun,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTheme } from 'next-themes';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import {
  Menu,
  MenuContent,
  MenuItem,
  MenuLabel,
  MenuSeparator,
  MenuTrigger,
} from '@/components/ui/dropdown';
import { api, signOut } from '@/lib/api';
import { dashboard, roles, type Page, type Viewer } from '@/lib/contracts';
import type { Notification } from '@/lib/student';
import { initials } from '@/lib/utils';
import { viewerKey } from '@/lib/viewer';

export function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();
  return (
    <Button
      type="button"
      size="icon"
      variant="ghost"
      aria-label="Toggle color theme"
      className="text-muted-foreground hover:text-foreground"
      onClick={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')}
    >
      <Sun className="dark:hidden" aria-hidden="true" />
      <Moon className="hidden dark:block" aria-hidden="true" />
    </Button>
  );
}

export function useRecentNotifications(
  viewer?: Viewer | null,
  refresh = false,
) {
  return useQuery({
    queryKey: ['notifications', viewer?.id, 'recent'],
    queryFn: ({ signal }) =>
      api<Page<Notification> & { unreadCount: number }>('/me/notifications', {
        signal,
        params: { limit: 3 },
      }),
    enabled:
      viewer?.role.code === 'STUDENT' || viewer?.role.code === 'INSTRUCTOR',
    refetchInterval: refresh ? 60_000 : false,
  });
}

export function NotificationDropdown({ viewer }: { viewer: Viewer }) {
  const query = useRecentNotifications(viewer);
  if (viewer.role.code === 'ADMIN') return null;
  return (
    <Menu>
      <MenuTrigger asChild>
        <Button
          type="button"
          size="icon"
          variant="ghost"
          aria-label="Notifications"
        >
          <Bell aria-hidden="true" />
        </Button>
      </MenuTrigger>
      <MenuContent className="w-64">
        <MenuLabel className="px-3 py-2 text-sm font-bold">
          Notifications
        </MenuLabel>
        <MenuSeparator className="mx-1 h-px bg-border" />
        <div className="px-3 py-4 text-sm leading-relaxed text-muted-foreground">
          {query.isPending ? (
            'Loading notifications…'
          ) : query.isError ? (
            'Couldn’t load notifications.'
          ) : query.data.items.length ? (
            <ul className="space-y-2">
              {query.data.items.map((item) => (
                <li
                  className={item.readAt ? '' : 'font-semibold text-foreground'}
                  key={item.id}
                >
                  <span className="line-clamp-3 whitespace-pre-line wrap-anywhere">
                    {item.message}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            'You have no notifications.'
          )}
        </div>
        <MenuItem asChild>
          <Link href={dashboard(viewer.role.code) + '/notifications'}>
            View all notifications
          </Link>
        </MenuItem>
      </MenuContent>
    </Menu>
  );
}

export function ProfileDropdown({ viewer }: { viewer: Viewer }) {
  const router = useRouter();
  const cache = useQueryClient();
  const home = dashboard(viewer.role.code);
  const logout = useMutation({
    mutationFn: signOut,
    onSettled: () => {
      cache.clear();
      cache.setQueryData(viewerKey, null);
      router.replace('/login');
      router.refresh();
    },
  });
  return (
    <Menu>
      <MenuTrigger asChild>
        <Button
          type="button"
          size="icon"
          variant="ghost"
          className="rounded-full"
          aria-label="Open account menu"
        >
          <span className="grid size-9 place-items-center rounded-full bg-secondary text-xs font-bold text-primary">
            {initials(viewer.displayName)}
          </span>
        </Button>
      </MenuTrigger>
      <MenuContent className="w-60">
        <MenuLabel className="grid gap-1 px-3 py-2">
          <span className="truncate text-sm font-bold">
            {viewer.displayName}
          </span>
          <span className="truncate text-xs font-normal text-muted-foreground">
            {roles[viewer.role.code]} · {viewer.email}
          </span>
        </MenuLabel>
        <MenuSeparator className="mx-1 my-1 h-px bg-border" />
        <MenuItem asChild>
          <Link href={home}>
            <LayoutDashboard aria-hidden="true" /> Dashboard
          </Link>
        </MenuItem>
        <MenuItem asChild>
          <Link href={`${home}/account`}>
            <Settings aria-hidden="true" /> Account settings
          </Link>
        </MenuItem>
        <MenuItem disabled={logout.isPending} onSelect={() => logout.mutate()}>
          <LogOut aria-hidden="true" /> Sign out
        </MenuItem>
      </MenuContent>
    </Menu>
  );
}
