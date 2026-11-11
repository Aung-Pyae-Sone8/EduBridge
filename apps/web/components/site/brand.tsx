import Link from 'next/link';
import { GraduationCap } from 'lucide-react';
import { cn } from '@/lib/utils';

export function Brand({ inverse = false }: { inverse?: boolean }) {
  return (
    <Link
      href="/"
      aria-label="EduBridge Myanmar home"
      className={cn(
        'inline-flex shrink-0 items-center gap-2.5 rounded-md',
        inverse && 'text-white',
      )}
    >
      <span
        className={cn(
          'grid size-10 place-items-center rounded-[0.8rem] bg-primary text-primary-foreground',
          inverse && 'bg-white/15 text-white',
        )}
      >
        <GraduationCap
          className="size-[22px]"
          strokeWidth={2}
          aria-hidden="true"
        />
      </span>
      <span className="grid">
        <span className="font-display text-[1.24rem] leading-none font-bold tracking-[-0.055em]">
          EduBridge
        </span>
        <span
          className={cn(
            'mt-[5px] text-[0.59rem] leading-none font-bold tracking-[0.18em] text-muted-foreground uppercase',
            inverse && 'text-emerald-100/85',
          )}
        >
          Myanmar
        </span>
      </span>
    </Link>
  );
}
