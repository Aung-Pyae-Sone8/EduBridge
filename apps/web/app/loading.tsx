import { Skeleton } from '@/components/ui/states';

export default function Loading() {
  return (
    <div role="status" className="site-width py-12">
      <span className="sr-only">Loading page</span>
      <Skeleton className="mb-6 h-9 max-w-sm" />
      <Skeleton className="h-60" />
    </div>
  );
}
