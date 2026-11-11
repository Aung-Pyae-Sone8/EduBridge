import Image from 'next/image';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { HomeCatalog } from '@/components/site/home-catalog';

export default function Home() {
  return (
    <>
      <section className="site-width grid items-center gap-9 py-10 sm:py-14 lg:grid-cols-[1.05fr_1fr] lg:gap-10 lg:py-[4.15rem]">
        <div className="max-w-[640px]">
          <p className="mb-5 flex items-center gap-2.5 text-sm font-semibold text-primary">
            <span
              className="size-2 rounded-full bg-primary"
              aria-hidden="true"
            />{' '}
            Online learning for Myanmar
          </p>
          <h1 className="hero-title font-bold">
            <span className="block">Learn at your pace.</span>{' '}
            <span className="block text-primary">Build what’s next.</span>
          </h1>
          <p className="mt-6 max-w-[430px] text-[1.03rem] leading-[1.8] text-muted-foreground sm:text-[1.08rem]">
            Explore self-paced courses, build practical skills, and pick up
            where you left off.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Button asChild size="lg">
              <Link href="/courses">
                Explore courses <ArrowRight aria-hidden="true" />
              </Link>
            </Button>
            <Button asChild size="lg" variant="outline">
              <Link href="/register">Create an account</Link>
            </Button>
          </div>
        </div>
        <div className="hero-image relative aspect-[1.2] overflow-hidden rounded-[1.5rem] bg-secondary sm:aspect-[1.45] lg:aspect-[1.19]">
          <Image
            src="/images/learning-at-home.jpg"
            alt="A learner taking notes beside her laptop in a sunlit home study"
            fill
            preload
            sizes="(min-width: 1280px) 560px, (min-width: 1024px) 47vw, 92vw"
            className="object-cover object-center"
          />
        </div>
      </section>
      <HomeCatalog />
    </>
  );
}
