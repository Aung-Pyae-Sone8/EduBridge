import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import {
  ArrowRight,
  BookOpen,
  ChartNoAxesCombined,
  GraduationCap,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Breadcrumbs } from '@/components/ui/navigation';

export const metadata: Metadata = { title: 'About' };

const features = [
  {
    icon: BookOpen,
    title: 'Learn on your schedule',
    body: 'Explore published courses and work through lessons in your own time.',
  },
  {
    icon: ChartNoAxesCombined,
    title: 'Keep track of your work',
    body: 'See your enrolled courses, lesson completion, and topic progress in your learning workspace.',
  },
  {
    icon: GraduationCap,
    title: 'Teach and review',
    body: 'Instructors build learning materials. Administrators review courses before publication.',
  },
];

export default function About() {
  return (
    <div className="site-width py-9 sm:py-12">
      <Breadcrumbs items={[{ label: 'Home', href: '/' }, { label: 'About' }]} />
      <div className="mt-8 grid items-center gap-9 lg:grid-cols-2 lg:gap-14">
        <div>
          <h1 className="max-w-xl text-5xl leading-[1.02] font-bold tracking-[-0.065em] sm:text-6xl">
            About EduBridge Myanmar
          </h1>
          <p className="mt-5 max-w-lg text-base leading-8 text-muted-foreground">
            EduBridge Myanmar brings self-paced courses, practical assessments,
            and learning progress into one place for learners and instructors in
            Myanmar.
          </p>
          <Button asChild size="lg" className="mt-7">
            <Link href="/courses">
              Explore the catalog <ArrowRight aria-hidden="true" />
            </Link>
          </Button>
        </div>
        <div className="relative aspect-[1.48] overflow-hidden rounded-[1.5rem] bg-secondary">
          <Image
            src="/images/learning-at-home.jpg"
            alt="A learner studying at home"
            fill
            sizes="(min-width: 1024px) 48vw, 92vw"
            className="object-cover"
          />
        </div>
      </div>
      <div className="mt-12 grid gap-4 pb-4 md:grid-cols-3">
        {features.map(({ icon: Icon, title, body }) => (
          <section key={title} className="rounded-xl border bg-card p-6">
            <span className="mb-4 grid size-10 place-items-center rounded-lg bg-secondary text-primary">
              <Icon className="size-5" aria-hidden="true" />
            </span>
            <h2 className="text-xl font-bold tracking-tight">{title}</h2>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              {body}
            </p>
          </section>
        ))}
      </div>
    </div>
  );
}
