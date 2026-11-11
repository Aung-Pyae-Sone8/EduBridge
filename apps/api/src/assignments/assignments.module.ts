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
  Req,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type { Request } from 'express';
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
import { UploadQuery, UploadsModule } from '../uploads/uploads.module.js';
import {
  AssignmentDto,
  AssignmentGradeDto,
  SubmissionDto,
} from './assignment.dto.js';
import { AssignmentsService } from './assignments.service.js';

@ApiTags('student assignments')
@ApiBearerAuth()
@RequireRoles('STUDENT')
@RequirePermissions(Permission.SubmitAssignments)
@Controller('courses/:courseId/assignments')
class StudentAssignmentController {
  constructor(
    @Inject(AssignmentsService)
    private readonly assignments: AssignmentsService,
  ) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'List assignments in an enrolled course' })
  list(
    @CurrentActor() actor: Actor,
    @Param('courseId', uuid) course: string,
    @Query() query: PaginationQueryDto,
  ) {
    return this.assignments.list(actor, course, query);
  }

  @Get(':assignmentId')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Read an assignment and your submission and feedback',
  })
  detail(
    @CurrentActor() actor: Actor,
    @Param('courseId', uuid) course: string,
    @Param('assignmentId', uuid) assignment: string,
  ) {
    return this.assignments.studentDetail(actor, course, assignment);
  }

  @Post(':assignmentId/uploads')
  @Header('Cache-Control', 'no-store')
  @ApiConsumes('application/pdf')
  @ApiBody({ schema: { type: 'string', format: 'binary' } })
  @ApiOperation({
    summary:
      'Upload a private PDF for an enrolled assignment with Content-Length',
  })
  upload(
    @CurrentActor() actor: Actor,
    @Param('courseId', uuid) course: string,
    @Param('assignmentId', uuid) assignment: string,
    @Query() query: UploadQuery,
    @Req() request: Request,
  ) {
    return this.assignments.upload(
      actor,
      course,
      assignment,
      query.fileName,
      request,
    );
  }

  @Put(':assignmentId/submission')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary:
      'Submit text or a scoped PDF, or replace the current ungraded revision before the deadline',
  })
  submit(
    @CurrentActor() actor: Actor,
    @Param('courseId', uuid) course: string,
    @Param('assignmentId', uuid) assignment: string,
    @Body() input: SubmissionDto,
  ) {
    return this.assignments.submit(actor, course, assignment, input);
  }

  @Get(':assignmentId/submission/download')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Get a signed download URL for your submitted PDF' })
  download(
    @CurrentActor() actor: Actor,
    @Param('courseId', uuid) course: string,
    @Param('assignmentId', uuid) assignment: string,
  ) {
    return this.assignments.download(actor, course, assignment);
  }
}

@ApiTags('assignment authoring and grading')
@ApiBearerAuth()
@RequireRoles('INSTRUCTOR')
@RequirePermissions(Permission.ReviewOwnAssignments)
@Controller('instructor/courses/:courseId/assignments')
class InstructorAssignmentController {
  constructor(
    @Inject(AssignmentsService)
    private readonly assignments: AssignmentsService,
  ) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'List assignments in an owned course' })
  list(
    @CurrentActor() actor: Actor,
    @Param('courseId', uuid) course: string,
    @Query() query: PaginationQueryDto,
  ) {
    return this.assignments.list(actor, course, query, true);
  }

  @Post()
  @ApiOperation({
    summary: 'Create an assignment with deadline and submission rules',
  })
  create(
    @CurrentActor() actor: Actor,
    @Param('courseId', uuid) course: string,
    @Body() input: AssignmentDto,
  ) {
    return this.assignments.author(actor, course, input);
  }

  @Put(':assignmentId')
  @ApiOperation({
    summary: 'Replace an assignment definition in an editable course',
  })
  update(
    @CurrentActor() actor: Actor,
    @Param('courseId', uuid) course: string,
    @Param('assignmentId', uuid) assignment: string,
    @Body() input: AssignmentDto,
  ) {
    return this.assignments.author(actor, course, input, assignment);
  }

  @Delete(':assignmentId')
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete an editable assignment' })
  remove(
    @CurrentActor() actor: Actor,
    @Param('courseId', uuid) course: string,
    @Param('assignmentId', uuid) assignment: string,
  ) {
    return this.assignments.remove(actor, course, assignment);
  }

  @Get(':assignmentId/submissions')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'List student submissions for an owned assignment' })
  submissions(
    @CurrentActor() actor: Actor,
    @Param('courseId', uuid) course: string,
    @Param('assignmentId', uuid) assignment: string,
    @Query() query: PaginationQueryDto,
  ) {
    return this.assignments.submissions(actor, course, assignment, query);
  }

  @Get(':assignmentId/submissions/:enrollmentId/download')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Get a signed PDF download URL for an owned assignment submission',
  })
  download(
    @CurrentActor() actor: Actor,
    @Param('courseId', uuid) course: string,
    @Param('assignmentId', uuid) assignment: string,
    @Param('enrollmentId', uuid) enrollment: string,
  ) {
    return this.assignments.download(actor, course, assignment, enrollment);
  }

  @Put(':assignmentId/submissions/:enrollmentId/grade')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary:
      'Publish a grade and feedback for the expected submission revision',
  })
  grade(
    @CurrentActor() actor: Actor,
    @Param('courseId', uuid) course: string,
    @Param('assignmentId', uuid) assignment: string,
    @Param('enrollmentId', uuid) enrollment: string,
    @Body() input: AssignmentGradeDto,
  ) {
    return this.assignments.grade(actor, course, assignment, enrollment, input);
  }
}

@Module({
  imports: [DatabaseModule, UploadsModule],
  controllers: [StudentAssignmentController, InstructorAssignmentController],
  providers: [AssignmentsService],
})
export class AssignmentsModule {}
