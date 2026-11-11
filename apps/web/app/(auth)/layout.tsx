import type { ReactNode } from 'react';
import Link from 'next/link';
import { ArrowLeft, BookOpen } from 'lucide-react';
import { Brand } from '@/components/site/brand';
import { ThemeToggle } from '@/components/site/account-controls';

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[minmax(20rem,0.86fr)_minmax(0,1.14fr)]">
      <aside className="pattern-panel relative hidden overflow-hidden bg-brand-deep p-10 text-white lg:flex lg:min-h-dvh lg:flex-col xl:p-14">
        <div
          aria-hidden="true"
          className="absolute -right-44 -bottom-52 size-[35rem] rounded-full border border-white/15"
        >
          <div className="absolute inset-[4rem] rounded-full border border-white/15" />
          <div className="absolute inset-[8rem] rounded-full border border-white/15" />
        </div>
        <div className="relative z-10">
          <Brand inverse />
        </div>
        <div className="relative z-10 my-auto max-w-md py-20">
          <span className="mb-6 grid size-14 place-items-center rounded-xl border border-white/20 bg-white/10">
            <BookOpen className="size-7" aria-hidden="true" />
          </span>
          <h2 className="max-w-sm text-5xl leading-[1.02] font-bold tracking-[-0.06em] xl:text-6xl">
            Your learning workspace
          </h2>
          <p className="mt-5 max-w-sm text-base leading-7 text-emerald-50/80">
            Access your courses, track your progress, and pick up where you left
            off.
          </p>
        </div>
        <Link
          href="/"
          className="relative z-10 inline-flex w-fit items-center gap-2 rounded-sm text-sm font-medium text-emerald-50 hover:underline"
        >
          <ArrowLeft className="size-4" aria-hidden="true" /> Back to home
        </Link>
      </aside>
      <main
        id="main-content"
        className="flex min-h-dvh flex-col px-5 py-5 sm:px-10 sm:py-7"
      >
        <div className="mx-auto flex w-full max-w-2xl items-center justify-between">
          <div className="lg:hidden">
            <Brand />
          </div>
          <div className="ml-auto">
            <ThemeToggle />
          </div>
        </div>
        <div className="mx-auto my-auto w-full max-w-[26rem] py-10 sm:py-14">
          {children}
        </div>
        <Link
          href="/"
          className="mx-auto inline-flex items-center gap-2 rounded-sm text-sm font-medium text-muted-foreground hover:text-primary lg:hidden"
        >
          <ArrowLeft className="size-4" aria-hidden="true" /> Back to home
        </Link>
      </main>
    </div>
  );
}
