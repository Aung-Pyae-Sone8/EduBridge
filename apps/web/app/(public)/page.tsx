import Image from 'next/image';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { HomeCatalog } from '@/components/site/home-catalog';

export default function Home() {
  return (
    <>
      <section className="site-width py-4 sm:py-8">
        <div className="grid overflow-hidden rounded-[2rem] bg-secondary lg:grid-cols-[1.05fr_1fr]">
          {/* Text */}
          <div className="flex flex-col justify-center px-6 py-10 sm:px-12 sm:py-14 lg:py-20 lg:pl-16">
            {/* <p className="mb-6 inline-flex w-fit items-center gap-2.5 rounded-full bg-background px-4 py-2 text-sm font-semibold text-primary">
              <span
                className="size-2 rounded-full bg-primary"
                aria-hidden="true"
              />
              Online learning for Myanmar
            </p> */}
            <h1 className="hero-title font-bold tracking-tight">
              <span className="block">Learn at your pace.</span>{' '}
              <span className="block text-primary">Build what’s next.</span>
            </h1>
            <p className="mt-6 max-w-[430px] text-[1.05rem] leading-[1.8] text-muted-foreground">
              Explore self-paced courses, build practical skills, and pick up
              where you left off.
            </p>
            <div className="mt-9 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
              <Button asChild size="lg" className="h-12 rounded-full px-7">
                <Link href="/courses">
                  Explore courses <ArrowRight aria-hidden="true" />
                </Link>
              </Button>
              <Button
                asChild
                size="lg"
                variant="outline"
                className="h-12 rounded-full bg-background px-7"
              >
                <Link href="/register">Create an account</Link>
              </Button>
            </div>
          </div>

          <div className="flex items-center px-3 pb-6 sm:px-6 sm:pb-10 lg:py-8 lg:pl-0">
            <Image
              src="/images/edubridge.jpg"
              alt="Two students learning online beside a laptop, books and a graduation cap"
              width={1080}
              height={675}
              preload
              sizes="(min-width: 1280px) 600px, (min-width: 1024px) 50vw, 92vw"
              className="h-auto w-full rounded-2xl mix-blend-multiply dark:mix-blend-normal"
            />
          </div>
        </div>
      </section>
      <HomeCatalog />
    </>
  );
}
