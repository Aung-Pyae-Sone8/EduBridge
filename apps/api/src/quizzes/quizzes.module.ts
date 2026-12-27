import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Inject,
  Module,
  Param,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import {
  CurrentActor,
  Permission,
  RequirePermissions,
  RequireRoles,
  type Actor,
} from '../auth/authorization.js';
import { PaginationQueryDto } from '../common/query.js';
import { uuid } from '../courses/course.dto.js';
import { DatabaseModule } from '../database/database.module.js';
import {
  ManualQuizGradeDto,
  QuizDto,
  StartQuizDto,
  SubmitQuizDto,
} from './quiz.dto.js';
import { QuizzesService } from './quizzes.service.js';

@ApiTags('student quizzes')
@ApiBearerAuth()
@RequireRoles('STUDENT')
@RequirePermissions(Permission.TakeQuizzes)
@Controller('courses/:courseId/quizzes')
class StudentQuizController {
  constructor(
    @Inject(QuizzesService) private readonly quizzes: QuizzesService,
  ) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'List course and lesson quizzes without answer keys',
  })
  list(
    @CurrentActor() actor: Actor,
    @Param('courseId', uuid) course: string,
    @Query() query: PaginationQueryDto,
  ) {
    return this.quizzes.list(actor, course, query);
  }

  @Post(':quizId/attempts')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary:
      'Start or resume the single timed attempt allowed per student and quiz',
  })
  @ApiResponse({
    status: 409,
    description: 'This quiz already has an attempt with another key',
  })
  @ApiResponse({ status: 410, description: 'This attempt key has expired' })
  start(
    @CurrentActor() actor: Actor,
    @Param('courseId', uuid) course: string,
    @Param('quizId', uuid) quiz: string,
    @Body() input: StartQuizDto,
  ) {
    return this.quizzes.start(actor, course, quiz, input.attemptKey);
  }

  @Get(':quizId/attempts')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'List your quiz attempts and final scores' })
  attempts(
    @CurrentActor() actor: Actor,
    @Param('courseId', uuid) course: string,
    @Param('quizId', uuid) quiz: string,
    @Query() query: PaginationQueryDto,
  ) {
    return this.quizzes.listAttempts(actor, course, quiz, query);
  }

  @Get(':quizId/attempts/:attemptId')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Read your attempt result and submitted-answer explanations',
  })
  detail(
    @CurrentActor() actor: Actor,
    @Param('courseId', uuid) course: string,
    @Param('quizId', uuid) quiz: string,
    @Param('attemptId', uuid) attempt: string,
  ) {
    return this.quizzes.detail(actor, course, quiz, attempt);
  }

  @Put(':quizId/attempts/:attemptId/submission')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Submit and grade objective answers before the server deadline',
  })
  @ApiResponse({
    status: 410,
    description: 'The attempt expired without accepting answers',
  })
  submit(
    @CurrentActor() actor: Actor,
    @Param('courseId', uuid) course: string,
    @Param('quizId', uuid) quiz: string,
    @Param('attemptId', uuid) attempt: string,
    @Body() input: SubmitQuizDto,
  ) {
    return this.quizzes.submit(actor, course, quiz, attempt, input);
  }
}

@ApiTags('quiz authoring and grading')
@ApiBearerAuth()
@RequireRoles('INSTRUCTOR')
@RequirePermissions(Permission.ManageOwnQuizzes)
@Controller('instructor/courses/:courseId/quizzes')
class InstructorQuizController {
  constructor(
    @Inject(QuizzesService) private readonly quizzes: QuizzesService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'List quizzes in an owned course' })
  list(
    @CurrentActor() actor: Actor,
    @Param('courseId', uuid) course: string,
    @Query() query: PaginationQueryDto,
  ) {
    return this.quizzes.list(actor, course, query, true);
  }

  @Post()
  @ApiOperation({
    summary: 'Create a course or lesson quiz in an editable course',
  })
  create(
    @CurrentActor() actor: Actor,
    @Param('courseId', uuid) course: string,
    @Body() input: QuizDto,
  ) {
    return this.quizzes.author(actor, course, input);
  }

  @Get(':quizId')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Read an owned quiz definition, including its answer key',
  })
  detail(
    @CurrentActor() actor: Actor,
    @Param('courseId', uuid) course: string,
    @Param('quizId', uuid) quiz: string,
  ) {
    return this.quizzes.authoredDetail(actor, course, quiz);
  }

  @Put(':quizId')
  @ApiOperation({ summary: 'Replace the full definition of an editable quiz' })
  update(
    @CurrentActor() actor: Actor,
    @Param('courseId', uuid) course: string,
    @Param('quizId', uuid) quiz: string,
    @Body() input: QuizDto,
  ) {
    return this.quizzes.author(actor, course, input, quiz);
  }

  @Delete(':quizId')
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete an editable quiz' })
  remove(
    @CurrentActor() actor: Actor,
    @Param('courseId', uuid) course: string,
    @Param('quizId', uuid) quiz: string,
  ) {
    return this.quizzes.remove(actor, course, quiz);
  }

  @Get(':quizId/attempts')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'List attempts for an owned quiz' })
  attempts(
    @CurrentActor() actor: Actor,
    @Param('courseId', uuid) course: string,
    @Param('quizId', uuid) quiz: string,
    @Query() query: PaginationQueryDto,
  ) {
    return this.quizzes.listAttempts(actor, course, quiz, query, true);
  }

  @Get(':quizId/attempts/:attemptId')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Read an owned quiz attempt for grading' })
  attempt(
    @CurrentActor() actor: Actor,
    @Param('courseId', uuid) course: string,
    @Param('quizId', uuid) quiz: string,
    @Param('attemptId', uuid) attempt: string,
  ) {
    return this.quizzes.detail(actor, course, quiz, attempt, true);
  }

  @Put(':quizId/attempts/:attemptId/grade')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Grade every pending short answer and finalize the score',
  })
  grade(
    @CurrentActor() actor: Actor,
    @Param('courseId', uuid) course: string,
    @Param('quizId', uuid) quiz: string,
    @Param('attemptId', uuid) attempt: string,
    @Body() input: ManualQuizGradeDto,
  ) {
    return this.quizzes.manualGrade(actor, course, quiz, attempt, input);
  }
}

@Module({
  imports: [DatabaseModule],
  controllers: [StudentQuizController, InstructorQuizController],
  providers: [QuizzesService],
})
export class QuizzesModule {}
