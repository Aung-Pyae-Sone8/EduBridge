import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsInt,
  IsISO8601,
  IsString,
  IsUUID,
  Length,
  Matches,
  Max,
  Min,
  ValidateIf,
} from 'class-validator';
import { TitleDto } from '../courses/course.dto.js';
import { plain, present, trimmed } from '../learning/learning-validation.js';

export class AssignmentDto extends TitleDto {
  @ApiProperty({ maxLength: 8000 })
  @Transform(trimmed)
  @IsString()
  @Length(1, 8000)
  @Matches(plain)
  prompt!: string;

  @ApiProperty({ format: 'date-time' })
  @IsISO8601({ strict: true, strictSeparator: true })
  @Matches(/T.*(?:Z|[+-]\d{2}:\d{2})$/)
  dueAt!: string;

  @ApiPropertyOptional({ default: true })
  @ValidateIf(present)
  @IsBoolean()
  allowFile?: boolean;

  @ApiPropertyOptional({ default: false })
  @ValidateIf(present)
  @IsBoolean()
  allowText?: boolean;

  @ApiPropertyOptional({ default: true })
  @ValidateIf(present)
  @IsBoolean()
  allowResubmission?: boolean;
}

export class SubmissionDto {
  @ApiProperty({ description: 'Current revision, or 0 for a first submission' })
  @IsInt()
  @Min(0)
  @Max(2147483646)
  expectedRevision!: number;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'PDF asset uploaded for this assignment',
  })
  @ValidateIf(present)
  @IsUUID('4')
  assetId?: string;

  @ApiPropertyOptional({ maxLength: 16000 })
  @ValidateIf(present)
  @IsString()
  @Length(1, 16000)
  @Matches(plain)
  @Transform(trimmed)
  text?: string;
}

export class AssignmentGradeDto {
  @ApiProperty({ description: 'Submission revision being graded' })
  @IsInt()
  @Min(1)
  @Max(2147483647)
  expectedRevision!: number;

  @ApiProperty({ minimum: 0, maximum: 100 })
  @IsInt()
  @Min(0)
  @Max(100)
  gradePercent!: number;

  @ApiProperty({ maxLength: 4000 })
  @Transform(trimmed)
  @IsString()
  @Length(1, 4000)
  @Matches(plain)
  feedback!: string;
}
