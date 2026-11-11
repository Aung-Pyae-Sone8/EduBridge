import Link from 'next/link';
import { Brand } from './brand';

export function Footer() {
  return (
    <footer className="border-t bg-card">
      <div className="site-width flex flex-wrap items-center justify-between gap-x-10 gap-y-6 py-9">
        <Brand />
        <nav
          aria-label="Footer"
          className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-muted-foreground"
        >
          <Link href="/courses" className="hover:text-primary">
            Courses
          </Link>
          <Link href="/about" className="hover:text-primary">
            About
          </Link>
          <Link href="/login" className="hover:text-primary">
            Sign in
          </Link>
        </nav>
        <p className="text-sm text-muted-foreground">
          © {new Date().getFullYear()} EduBridge Myanmar
        </p>
      </div>
    </footer>
  );
}
