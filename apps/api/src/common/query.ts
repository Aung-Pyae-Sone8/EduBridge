import { BadRequestException } from '@nestjs/common';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsIn, IsInt, IsString, Max, Min, ValidateIf } from 'class-validator';

const integerFromQuery = ({ value }: { value: unknown }) =>
  typeof value === 'string' && /^[0-9]+$/.test(value) ? Number(value) : value;

export class PaginationQueryDto {
  @ApiPropertyOptional({
    type: Number,
    minimum: 1,
    maximum: 10_000,
    default: 1,
  })
  @Transform(integerFromQuery)
  @IsInt()
  @Min(1)
  @Max(10_000)
  page = 1;

  @ApiPropertyOptional({ type: Number, minimum: 1, maximum: 100, default: 20 })
  @Transform(integerFromQuery)
  @IsInt()
  @Min(1)
  @Max(100)
  limit = 20;
}

type SortDirection = 'asc' | 'desc';

export class ListQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ type: String })
  @ValidateIf((_, value) => value !== undefined)
  @IsString()
  sortBy?: string;

  @ApiPropertyOptional({ enum: ['asc', 'desc'], default: 'asc' })
  @IsIn(['asc', 'desc'])
  sortDirection: SortDirection = 'asc';
}

export function pagination({ page, limit }: PaginationQueryDto) {
  return { skip: (page - 1) * limit, take: limit };
}

export function paginated<T>(
  items: T[],
  total: number,
  { page, limit }: PaginationQueryDto,
) {
  return {
    items,
    pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
  };
}

export function sortOrder<Field extends string>(
  query: ListQueryDto,
  fields: readonly Field[],
  defaultField: Field,
  uniqueField: Field,
) {
  const field = fields.find((key) => key === (query.sortBy ?? defaultField));
  if (!field) throw new BadRequestException('Unsupported sort field');
  const primary = { [field]: query.sortDirection } as Partial<
    Record<Field, SortDirection>
  >;
  const tieBreaker = { [uniqueField]: 'asc' } as Partial<
    Record<Field, SortDirection>
  >;
  return field === uniqueField ? [primary] : [primary, tieBreaker];
}

export function filters<T extends object, K extends keyof T>(
  query: T,
  fields: readonly K[],
) {
  const result: Partial<Pick<T, K>> = {};
  for (const field of fields) {
    if (query[field] !== undefined) result[field] = query[field];
  }
  return result;
}
