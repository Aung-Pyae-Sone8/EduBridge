import type { Metadata } from 'next';
import { Catalog, type CatalogFilters } from '@/components/site/catalog';
import { courseLevels } from '@/lib/contracts';

export const metadata: Metadata = { title: 'Course catalog' };
type Search = Record<string, string | string[] | undefined>;
function scalar(value: Search[string]) {
  return typeof value === 'string' ? value : undefined;
}
function slug(value: string | undefined) {
  return value && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value) && value.length <= 80
    ? value
    : undefined;
}

export default async function CoursesPage({
  searchParams,
}: {
  searchParams: Promise<Search>;
}) {
  const params = await searchParams;
  const level = courseLevels.find((value) => value === scalar(params.level));
  const cursor = scalar(params.cursor);
  const filters: CatalogFilters = {
    search: scalar(params.search)?.trim().slice(0, 120) || undefined,
    category: slug(scalar(params.category)),
    topic: slug(scalar(params.topic)),
    level,
    sort: scalar(params.sort) === 'popular' ? 'popular' : undefined,
    cursor:
      cursor && /^[A-Za-z0-9_-]{1,160}$/.test(cursor) ? cursor : undefined,
  };
  return (
    <Catalog
      filters={filters}
      key={JSON.stringify([
        filters.search,
        filters.category,
        filters.topic,
        filters.level,
        filters.sort,
      ])}
    />
  );
}
