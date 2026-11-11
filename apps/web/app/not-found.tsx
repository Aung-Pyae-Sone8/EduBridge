import Link from 'next/link';
import { Brand } from '@/components/site/brand';
import { Button } from '@/components/ui/button';

export default function NotFound() {
  return (
    <main
      id="main-content"
      className="site-width grid min-h-[65dvh] content-center justify-items-start gap-5 py-12"
    >
      <Brand />
      <h1 className="text-4xl font-bold tracking-tight">Page not found</h1>
      <p className="text-sm text-muted-foreground">
        The page may have moved or is no longer available.
      </p>
      <Button asChild>
        <Link href="/">Back to home</Link>
      </Button>
    </main>
  );
}
