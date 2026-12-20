import { lessonFormats } from '@edubridge/shared-types';
import { MAX_VIDEO_SECONDS } from '../learning/learning-metrics.js';
import { ParseUUIDPipe } from '@nestjs/common';
import {
  ApiProperty,
  ApiPropertyOptional,
  OmitType,
  PartialType,
} from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsBase64,
  IsBoolean,
  IsEnum,
  IsInt,
  IsIn,
  Min,
  Max,
  IsString,
  IsUUID,
  IsUrl,
  Length,
  Matches,
  ValidateIf,
} from 'class-validator';
import {
  CourseLevel,
  CourseReviewStatus,
  CourseStatus,
} from '../../generated/prisma/client.js';
import { PaginationQueryDto } from '../common/query.js';

export const uuid = new ParseUUIDPipe({ version: '4' });
const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;
const provided = (_: object, value: unknown) => value !== undefined;
const singleLine = /^[^\p{Cc}]+$/u;
const plainText = /^(?:\P{Cc}|[\n\r\t])*$/u;
const slug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export class TaxonomyDto {
  @ApiProperty({ maxLength: 80 })
  @IsString()
  @Length(1, 80)
  @Matches(slug)
  slug!: string;

  @ApiProperty({ maxLength: 120 })
  @Transform(trim)
  @IsString()
  @Length(1, 120)
  @Matches(singleLine)
  label!: string;
}
export class TaxonomyPatchDto extends PartialType(TaxonomyDto, {
  skipNullProperties: false,
}) {}

export class TitleDto {
  @ApiProperty({ maxLength: 180 })
  @Transform(trim)
  @IsString()
  @Length(1, 180)
  @Matches(singleLine)
  title!: string;
}
export class CourseDto extends TitleDto {
  @ApiProperty({ maxLength: 140 })
  @IsString()
  @Length(1, 140)
  @Matches(slug)
  slug!: string;

  @ApiProperty({ maxLength: 4000 })
  @Transform(trim)
  @IsString()
  @Length(1, 4000)
  @Matches(plainText)
  summary!: string;

  @ApiPropertyOptional({ type: [String], maxItems: 20 })
  @ValidateIf(provided)
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  @Length(1, 300, { each: true })
  @Matches(singleLine, { each: true })
  objectives?: string[];

  @ApiPropertyOptional({ nullable: true, maxLength: 2048 })
  @ValidateIf((_, value) => value !== undefined && value !== null)
  @IsString()
  @Length(1, 2048)
  @IsUrl({ protocols: ['https'], require_protocol: true, disallow_auth: true })
  thumbnailUrl?: string | null;

  @ApiPropertyOptional({ format: 'byte', maxLength: 320000, writeOnly: true })
  @ValidateIf(provided)
  @IsString()
  @Length(1, 320000)
  @IsBase64()
  thumbnailImage?: string;

  @ApiProperty({ enum: CourseLevel })
  @IsEnum(CourseLevel)
  level!: CourseLevel;

  @ApiProperty({ format: 'uuid' })
  @IsUUID('4')
  categoryId!: string;

  @ApiPropertyOptional({ type: [String], maxItems: 20 })
  @ValidateIf(provided)
  @IsArray()
  @ArrayMaxSize(20)
  @ArrayUnique()
  @IsUUID('4', { each: true })
  topicIds?: string[];
}
export class CoursePatchDto extends PartialType(CourseDto, {
  skipNullProperties: false,
}) {}

export class LessonDto extends TitleDto {
  @ApiPropertyOptional({
    maxLength: 16000,
    description: 'Plain text lesson content or notes',
  })
  @ValidateIf(provided)
  @Transform(trim)
  @IsString()
  @Length(0, 16000)
  @Matches(plainText)
  body?: string;

  @ApiPropertyOptional({ enum: [...lessonFormats], default: 'VIDEO' })
  @ValidateIf(provided)
  @IsIn(lessonFormats)
  format?: (typeof lessonFormats)[number];

  @ApiPropertyOptional({ type: Boolean, default: false })
  @ValidateIf(provided)
  @IsBoolean()
  previewable?: boolean;
  @ApiPropertyOptional({
    minimum: 1,
    maximum: MAX_VIDEO_SECONDS,
    description: 'Video duration in seconds',
  })
  @ValidateIf(provided)
  @IsInt()
  @Min(1)
  @Max(MAX_VIDEO_SECONDS)
  durationSeconds?: number;
}
export class LessonPatchDto extends PartialType(LessonDto, {
  skipNullProperties: false,
}) {}

export class OrderDto {
  @ApiProperty({
    type: [String],
    maxItems: 200,
    description: 'All sibling IDs in the desired order',
  })
  @IsArray()
  @ArrayMaxSize(200)
  @ArrayUnique()
  @IsUUID('4', { each: true })
  ids!: string[];
}
export class ResourceDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID('4')
  assetId!: string;

  @ApiProperty({ maxLength: 180 })
  @Transform(trim)
  @IsString()
  @Length(1, 180)
  @Matches(singleLine)
  label!: string;
}
export class ReasonDto {
  @ApiProperty({ maxLength: 500 })
  @Transform(trim)
  @IsString()
  @Length(1, 500)
  @Matches(plainText)
  reason!: string;
}
export class CatalogQuery extends OmitType(PaginationQueryDto, [
  'page',
] as const) {
  @ApiPropertyOptional({ maxLength: 120 })
  @ValidateIf(provided)
  @Transform(trim)
  @IsString()
  @Length(1, 120)
  @Matches(singleLine)
  search?: string;

  @ApiPropertyOptional({ description: 'Category slug' })
  @ValidateIf(provided)
  @IsString()
  @Length(1, 80)
  @Matches(slug)
  category?: string;

  @ApiPropertyOptional({ description: 'Topic slug' })
  @ValidateIf(provided)
  @IsString()
  @Length(1, 80)
  @Matches(slug)
  topic?: string;

  @ApiPropertyOptional({ enum: CourseLevel })
  @ValidateIf(provided)
  @IsEnum(CourseLevel)
  level?: CourseLevel;

  @ApiPropertyOptional({ enum: ['newest', 'popular'], default: 'newest' })
  @ValidateIf(provided)
  @IsIn(['newest', 'popular'])
  sort?: 'newest' | 'popular';

  @ApiPropertyOptional({
    description: 'Cursor returned with the previous result',
  })
  @ValidateIf(provided)
  @IsString()
  @Length(1, 160)
  @Matches(/^[A-Za-z0-9_-]+$/)
  cursor?: string;
}
export class ManagementQuery extends PaginationQueryDto {
  @ApiPropertyOptional({ maxLength: 120 })
  @ValidateIf(provided)
  @Transform(trim)
  @IsString()
  @Length(1, 120)
  @Matches(singleLine)
  search?: string;

  @ApiPropertyOptional({ enum: CourseStatus })
  @ValidateIf(provided)
  @IsEnum(CourseStatus)
  status?: CourseStatus;

  @ApiPropertyOptional({ enum: CourseReviewStatus })
  @ValidateIf(provided)
  @IsEnum(CourseReviewStatus)
  reviewStatus?: CourseReviewStatus;
}
