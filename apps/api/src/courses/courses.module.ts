import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Inject,
  Module,
  Param,
  Patch,
  Post,
  Query,
  StreamableFile,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  CurrentActor,
  Permission,
  Public,
  RequirePermissions,
  RequireRoles,
  type Actor,
} from '../auth/authorization.js';
import { RawResponse } from '../common/http.js';
import { DatabaseModule } from '../database/database.module.js';
import {
  CatalogQuery,
  CourseDto,
  CoursePatchDto,
  ManagementQuery,
  ReasonDto,
  uuid,
} from './course.dto.js';
import { CoursesService } from './courses.service.js';

@ApiTags('course catalog')
@Public()
@Controller('courses')
class CatalogController {
  constructor(
    @Inject(CoursesService) private readonly courses: CoursesService,
  ) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary:
      'Search and filter published courses by category, topic, and level',
  })
  list(@Query() query: CatalogQuery) {
    return this.courses.catalog(query);
  }

  @Get('thumbnails/:imageId')
  @RawResponse()
  @Header('Cache-Control', 'public, max-age=3600')
  @Header('X-Content-Type-Options', 'nosniff')
  @ApiOperation({ summary: 'Read a course thumbnail' })
  async thumbnail(@Param('imageId', uuid) id: string) {
    return new StreamableFile(await this.courses.thumbnail(id), {
      type: 'image/webp',
    });
  }

  @Get(':courseId')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Read a published course and its public lesson outline',
  })
  detail(@Param('courseId', uuid) id: string) {
    return this.courses.publicDetail(id);
  }
}

@ApiTags('instructor courses')
@ApiBearerAuth()
@RequireRoles('INSTRUCTOR')
@RequirePermissions(Permission.ManageOwnCourses)
@Controller('instructor/courses')
class InstructorCoursesController {
  constructor(
    @Inject(CoursesService) private readonly courses: CoursesService,
  ) {}

  @Post()
  @ApiOperation({ summary: 'Create an owned draft course' })
  create(@CurrentActor() actor: Actor, @Body() input: CourseDto) {
    return this.courses.create(actor, input);
  }

  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'List owned courses with publication and review filters',
  })
  list(@CurrentActor() actor: Actor, @Query() query: ManagementQuery) {
    return this.courses.list(query, actor.userId);
  }

  @Get(':courseId')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary:
      'Read an owned course with its curriculum outline and review status',
  })
  detail(@CurrentActor() actor: Actor, @Param('courseId', uuid) id: string) {
    return this.courses.detail(id, actor.userId);
  }

  @Patch(':courseId')
  @ApiOperation({ summary: 'Update owned course metadata and topic tags' })
  update(
    @CurrentActor() actor: Actor,
    @Param('courseId', uuid) id: string,
    @Body() input: CoursePatchDto,
  ) {
    return this.courses.update(actor, id, input);
  }

  @Post(':courseId/submit')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Submit complete draft content for administrator review',
  })
  submit(@CurrentActor() actor: Actor, @Param('courseId', uuid) id: string) {
    return this.courses.submit(actor, id);
  }

  @Post(':courseId/publish')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Publish an approved course and freeze its curriculum',
  })
  publish(@CurrentActor() actor: Actor, @Param('courseId', uuid) id: string) {
    return this.courses.publish(actor, id, true);
  }

  @Post(':courseId/unpublish')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Remove an owned course from the catalog and learner delivery',
  })
  unpublish(@CurrentActor() actor: Actor, @Param('courseId', uuid) id: string) {
    return this.courses.publish(actor, id, false);
  }

  @Post(':courseId/archive')
  @HttpCode(200)
  @ApiOperation({ summary: 'Archive an owned course and retain its history' })
  archive(@CurrentActor() actor: Actor, @Param('courseId', uuid) id: string) {
    return this.courses.archive(actor, id);
  }
}

@ApiTags('course administration')
@ApiBearerAuth()
@RequireRoles('ADMIN')
@RequirePermissions(Permission.ReviewCourses)
@Controller('admin/courses')
class CourseReviewController {
  constructor(
    @Inject(CoursesService) private readonly courses: CoursesService,
  ) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'List the review queue, defaulting to pending submissions',
  })
  list(@Query() query: ManagementQuery) {
    return this.courses.list(query);
  }

  @Get(':courseId')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Read a course and its curriculum outline for review',
  })
  detail(@Param('courseId', uuid) id: string) {
    return this.courses.detail(id);
  }

  @Post(':courseId/approve')
  @HttpCode(200)
  @ApiOperation({
    summary:
      'Approve a submitted course for publication and audit the decision',
  })
  approve(
    @CurrentActor() actor: Actor,
    @Param('courseId', uuid) id: string,
    @Body() input: ReasonDto,
  ) {
    return this.courses.review(actor, id, 'APPROVED', input.reason);
  }

  @Post(':courseId/reject')
  @HttpCode(200)
  @ApiOperation({ summary: 'Reject a submission with an audited reason' })
  reject(
    @CurrentActor() actor: Actor,
    @Param('courseId', uuid) id: string,
    @Body() input: ReasonDto,
  ) {
    return this.courses.review(actor, id, 'REJECTED', input.reason);
  }

  @Post(':courseId/hide')
  @HttpCode(200)
  @RequirePermissions(Permission.ModerateContent)
  @ApiOperation({
    summary: 'Hide a published course and prevent instructor republication',
  })
  hide(
    @CurrentActor() actor: Actor,
    @Param('courseId', uuid) id: string,
    @Body() input: ReasonDto,
  ) {
    return this.courses.moderate(actor, id, true, input.reason);
  }

  @Post(':courseId/restore')
  @HttpCode(200)
  @RequirePermissions(Permission.ModerateContent)
  @ApiOperation({ summary: 'Restore a course hidden by moderation' })
  restore(
    @CurrentActor() actor: Actor,
    @Param('courseId', uuid) id: string,
    @Body() input: ReasonDto,
  ) {
    return this.courses.moderate(actor, id, false, input.reason);
  }
}

@Module({
  imports: [DatabaseModule],
  controllers: [
    CatalogController,
    InstructorCoursesController,
    CourseReviewController,
  ],
  providers: [CoursesService],
})
export class CoursesModule {}
