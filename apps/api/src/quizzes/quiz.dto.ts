import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsObject,
  IsString,
  IsUUID,
  Length,
  Matches,
  Max,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { QuestionKind } from '../../generated/prisma/client.js';
import { TitleDto } from '../courses/course.dto.js';

import { plain, present, trimmed } from '../learning/learning-validation.js';

class OptionDto {
  @ApiProperty({ maxLength: 300 })
  @Transform(trimmed)
  @IsString()
  @Length(1, 300)
  @Matches(plain)
  text!: string;

  @ApiProperty()
  @IsBoolean()
  correct!: boolean;
}

class QuestionDto {
  @ApiProperty({ enum: QuestionKind })
  @IsEnum(QuestionKind)
  kind!: QuestionKind;

  @ApiProperty({ maxLength: 1000 })
  @Transform(trimmed)
  @IsString()
  @Length(1, 1000)
  @Matches(plain)
  prompt!: string;

  @ApiPropertyOptional({ maxLength: 1500 })
  @ValidateIf(present)
  @Transform(trimmed)
  @IsString()
  @Length(1, 1500)
  @Matches(plain)
  explanation?: string;

  @ApiPropertyOptional({ type: [OptionDto], maxItems: 8 })
  @ValidateIf(present)
  @IsArray()
  @ArrayMaxSize(8)
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => OptionDto)
  options?: OptionDto[];
}

export class QuizDto extends TitleDto {
  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Lesson in this course, if applicable',
  })
  @ValidateIf(present)
  @IsUUID('4')
  lessonId?: string;

  @ApiProperty({ minimum: 0, maximum: 100 })
  @IsInt()
  @Min(0)
  @Max(100)
  passPercent!: number;

  @ApiProperty({ minimum: 30, maximum: 10800 })
  @IsInt()
  @Min(30)
  @Max(10800)
  timeLimitSeconds!: number;

  @ApiPropertyOptional({ default: false })
  @ValidateIf(present)
  @IsBoolean()
  required?: boolean;

  @ApiPropertyOptional({ default: false })
  @ValidateIf(present)
  @IsBoolean()
  randomizeQuestions?: boolean;

  @ApiPropertyOptional({ default: false })
  @ValidateIf(present)
  @IsBoolean()
  randomizeOptions?: boolean;

  @ApiProperty({ type: [QuestionDto], minItems: 1, maxItems: 30 })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(30)
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => QuestionDto)
  questions!: QuestionDto[];
}

export class StartQuizDto {
  @ApiProperty({
    format: 'uuid',
    description: 'Reuse this client-generated UUID when retrying the start',
  })
  @IsUUID('4')
  attemptKey!: string;
}

class ResponseDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID('4')
  questionId!: string;

  @ApiPropertyOptional({ type: [String], maxItems: 8 })
  @ValidateIf(present)
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(8)
  @ArrayUnique()
  @IsUUID('4', { each: true })
  optionIds?: string[];

  @ApiPropertyOptional({ maxLength: 2000 })
  @ValidateIf(present)
  @Transform(trimmed)
  @IsString()
  @Length(1, 2000)
  @Matches(plain)
  text?: string;
}

export class SubmitQuizDto {
  @ApiProperty({
    type: [ResponseDto],
    maxItems: 30,
    description: 'Omit unanswered questions',
  })
  @IsArray()
  @ArrayMaxSize(30)
  @ArrayUnique((response: ResponseDto) =>
    typeof response?.questionId === 'string'
      ? response.questionId.toLowerCase()
      : undefined,
  )
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => ResponseDto)
  responses!: ResponseDto[];
}

class ManualAnswerDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID('4')
  questionId!: string;

  @ApiProperty()
  @IsBoolean()
  correct!: boolean;

  @ApiPropertyOptional({ maxLength: 1000 })
  @ValidateIf(present)
  @Transform(trimmed)
  @IsString()
  @Length(1, 1000)
  @Matches(plain)
  feedback?: string;
}

export class ManualQuizGradeDto {
  @ApiProperty({ type: [ManualAnswerDto], minItems: 1, maxItems: 30 })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(30)
  @ArrayUnique((answer: ManualAnswerDto) =>
    typeof answer?.questionId === 'string'
      ? answer.questionId.toLowerCase()
      : undefined,
  )
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => ManualAnswerDto)
  answers!: ManualAnswerDto[];
}
