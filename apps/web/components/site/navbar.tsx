'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Menu } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  Modal,
  ModalContent,
  ModalDescription,
  ModalTitle,
  ModalTrigger,
} from '@/components/ui/dialog';
import { dashboard } from '@/lib/contracts';
import { cn } from '@/lib/utils';
import { useViewer } from '@/lib/viewer';
import { Brand } from './brand';
import { ProfileDropdown, ThemeToggle } from './account-controls';

const links = [
  { href: '/', label: 'Home' },
  { href: '/courses', label: 'Courses' },
  { href: '/about', label: 'About' },
];

export function Navbar() {
  const pathname = usePathname();
  const { data: viewer, isPending } = useViewer();
  const [open, setOpen] = useState(false);
  const active = (href: string) =>
    href === '/'
      ? pathname === '/'
      : pathname === href || pathname.startsWith(`${href}/`);
  return (
    <header className="relative z-10 border-b bg-background">
      <div className="site-width grid min-h-[73px] grid-cols-[1fr_auto] items-center gap-3 md:grid-cols-[1fr_auto_1fr]">
        <div className="flex">
          <Brand />
        </div>
        <nav
          aria-label="Main navigation"
          className="hidden items-center gap-8 md:flex"
        >
          {links.map(({ href, label }) => (
            <Link
              key={href}
              href={href}
              aria-current={active(href) ? 'page' : undefined}
              className={cn(
                'rounded-sm py-1 text-sm font-medium text-muted-foreground hover:text-primary',
                active(href) && 'font-semibold text-primary',
              )}
            >
              {label}
            </Link>
          ))}
        </nav>
        <div className="flex items-center justify-end gap-1.5 sm:gap-2">
          <ThemeToggle />
          <div className="hidden items-center gap-2 md:flex">
            {viewer ? (
              <>
                <Button asChild size="sm" variant="outline">
                  <Link href={dashboard(viewer.role.code)}>Dashboard</Link>
                </Button>
                <ProfileDropdown viewer={viewer} />
              </>
            ) : (
              <>
                <Button asChild variant="ghost" size="sm">
                  <Link href="/login">Sign in</Link>
                </Button>
                <Button asChild size="sm">
                  <Link href="/register">Get started</Link>
                </Button>
              </>
            )}
          </div>
          <div className="md:hidden">
            <Modal open={open} onOpenChange={setOpen}>
              <ModalTrigger asChild>
                <Button
                  type="button"
                  size="icon"
                  variant="outline"
                  aria-label="Open navigation"
                >
                  <Menu aria-hidden="true" />
                </Button>
              </ModalTrigger>
              <ModalContent className="gap-5">
                <ModalTitle className="font-display text-xl font-bold">
                  Navigation
                </ModalTitle>
                <ModalDescription className="sr-only">
                  Browse EduBridge Myanmar
                </ModalDescription>
                <nav aria-label="Mobile navigation" className="grid gap-2">
                  {links.map(({ href, label }) => (
                    <Link
                      key={href}
                      href={href}
                      onClick={() => setOpen(false)}
                      aria-current={active(href) ? 'page' : undefined}
                      className={cn(
                        'rounded-md px-3 py-2.5 text-sm font-semibold hover:bg-muted',
                        active(href) && 'bg-secondary text-primary',
                      )}
                    >
                      {label}
                    </Link>
                  ))}
                </nav>
                <div className="grid gap-2 border-t pt-4">
                  {viewer ? (
                    <Button asChild>
                      <Link
                        href={dashboard(viewer.role.code)}
                        onClick={() => setOpen(false)}
                      >
                        Dashboard
                      </Link>
                    </Button>
                  ) : (
                    <>
                      <Button asChild>
                        <Link href="/register" onClick={() => setOpen(false)}>
                          Get started
                        </Link>
                      </Button>
                      <Button asChild variant="outline">
                        <Link href="/login" onClick={() => setOpen(false)}>
                          Sign in
                        </Link>
                      </Button>
                    </>
                  )}
                </div>
              </ModalContent>
            </Modal>
          </div>
          {isPending && (
            <span className="sr-only" role="status">
              Checking your account
            </span>
          )}
        </div>
      </div>
    </header>
  );
}
