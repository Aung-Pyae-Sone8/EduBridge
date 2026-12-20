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
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import {
  CurrentActor,
  Permission,
  Public,
  RequirePermissions,
  RequireRoles,
  type Actor,
} from '../auth/authorization.js';
import { DatabaseModule } from '../database/database.module.js';
import { UploadsModule } from '../uploads/uploads.module.js';
import {
  LessonDto,
  LessonPatchDto,
  OrderDto,
  ResourceDto,
  TitleDto,
  uuid,
} from './course.dto.js';
import { CurriculumService } from './curriculum.service.js';
import { DeliveryService } from './delivery.service.js';

const grant = {
  description: 'Time-limited signed download URL',
  schema: {
    type: 'object',
    required: ['data'],
    properties: {
      data: {
        type: 'object',
        required: ['url', 'expiresIn'],
        properties: {
          url: { type: 'string', format: 'uri' },
          expiresIn: { type: 'integer', example: 60 },
        },
      },
    },
  },
};

@ApiTags('curriculum authoring')
@ApiBearerAuth()
@RequireRoles('INSTRUCTOR')
@RequirePermissions(Permission.ManageOwnLessons)
@Controller('instructor/courses/:courseId')
class CurriculumController {
  constructor(
    @Inject(CurriculumService) private readonly curriculum: CurriculumService,
    @Inject(DeliveryService) private readonly delivery: DeliveryService,
  ) {}

  @Post('sections')
  @ApiOperation({ summary: 'Append a section to an owned editable course' })
  createSection(
    @CurrentActor() actor: Actor,
    @Param('courseId', uuid) course: string,
    @Body() input: TitleDto,
  ) {
    return this.curriculum.createSection(actor, course, input.title);
  }

  @Put('sections/order')
  @ApiOperation({ summary: 'Reorder all sections in an owned editable course' })
  reorderSections(
    @CurrentActor() actor: Actor,
    @Param('courseId', uuid) course: string,
    @Body() input: OrderDto,
  ) {
    return this.curriculum.reorderSections(actor, course, input.ids);
  }

  @Patch('sections/:sectionId')
  @ApiOperation({ summary: 'Rename a section' })
  updateSection(
    @CurrentActor() actor: Actor,
    @Param('courseId', uuid) course: string,
    @Param('sectionId', uuid) section: string,
    @Body() input: TitleDto,
  ) {
    return this.curriculum.updateSection(actor, course, section, input.title);
  }

  @Delete('sections/:sectionId')
  @HttpCode(204)
  @ApiOperation({
    summary:
      'Delete an editable section, its lessons, and their resource links',
  })
  deleteSection(
    @CurrentActor() actor: Actor,
    @Param('courseId', uuid) course: string,
    @Param('sectionId', uuid) section: string,
  ) {
    return this.curriculum.deleteSection(actor, course, section);
  }

  @Post('sections/:sectionId/lessons')
  @ApiOperation({ summary: 'Create a text, video, or document lesson' })
  createLesson(
    @CurrentActor() actor: Actor,
    @Param('courseId', uuid) course: string,
    @Param('sectionId', uuid) section: string,
    @Body() input: LessonDto,
  ) {
    return this.curriculum.createLesson(actor, course, section, input);
  }

  @Put('sections/:sectionId/lessons/order')
  @ApiOperation({ summary: 'Reorder all lessons in an editable section' })
  reorderLessons(
    @CurrentActor() actor: Actor,
    @Param('courseId', uuid) course: string,
    @Param('sectionId', uuid) section: string,
    @Body() input: OrderDto,
  ) {
    return this.curriculum.reorderLessons(actor, course, section, input.ids);
  }

  @Patch('lessons/:lessonId')
  @ApiOperation({
    summary: 'Update lesson content, format, title, or preview flag',
  })
  updateLesson(
    @CurrentActor() actor: Actor,
    @Param('courseId', uuid) course: string,
    @Param('lessonId', uuid) lesson: string,
    @Body() input: LessonPatchDto,
  ) {
    return this.curriculum.updateLesson(actor, course, lesson, input);
  }

  @Delete('lessons/:lessonId')
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete an editable lesson and its resource links' })
  deleteLesson(
    @CurrentActor() actor: Actor,
    @Param('courseId', uuid) course: string,
    @Param('lessonId', uuid) lesson: string,
  ) {
    return this.curriculum.deleteLesson(actor, course, lesson);
  }

  @Post('lessons/:lessonId/resources')
  @ApiOperation({
    summary: 'Attach one file to a lesson with no existing attachment',
  })
  attach(
    @CurrentActor() actor: Actor,
    @Param('courseId', uuid) course: string,
    @Param('lessonId', uuid) lesson: string,
    @Body() input: ResourceDto,
  ) {
    return this.curriculum.attach(actor, course, lesson, input);
  }

  @Delete('lessons/:lessonId/resources/:resourceId')
  @HttpCode(204)
  @ApiOperation({ summary: 'Detach a resource from an editable lesson' })
  detach(
    @CurrentActor() actor: Actor,
    @Param('courseId', uuid) course: string,
    @Param('lessonId', uuid) lesson: string,
    @Param('resourceId', uuid) resource: string,
  ) {
    return this.curriculum.detach(actor, course, lesson, resource);
  }

  @Get('lessons/:lessonId')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Read lesson content and available resources for authoring',
  })
  readLesson(
    @CurrentActor() actor: Actor,
    @Param('courseId', uuid) course: string,
    @Param('lessonId', uuid) lesson: string,
  ) {
    return this.delivery.lesson({ kind: 'owner', actor }, course, lesson);
  }

  @Get('lessons/:lessonId/resources/:resourceId/download')
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse(grant)
  @ApiOperation({ summary: 'Get a signed resource URL for an owned course' })
  download(
    @CurrentActor() actor: Actor,
    @Param('courseId', uuid) course: string,
    @Param('lessonId', uuid) lesson: string,
    @Param('resourceId', uuid) resource: string,
    @Query('disposition') disposition?: string,
  ) {
    return this.delivery.resource(
      { kind: 'owner', actor },
      course,
      lesson,
      resource,
      disposition === 'attachment',
    );
  }
}

@ApiTags('lesson delivery')
@Controller('courses/:courseId')
class LessonDeliveryController {
  constructor(
    @Inject(DeliveryService) private readonly delivery: DeliveryService,
  ) {}

  @Get('previews/:lessonId')
  @Public()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Read a public preview lesson in a published course',
  })
  preview(
    @Param('courseId', uuid) course: string,
    @Param('lessonId', uuid) lesson: string,
  ) {
    return this.delivery.lesson({ kind: 'preview' }, course, lesson);
  }

  @Get('previews/:lessonId/resources/:resourceId/download')
  @Public()
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse(grant)
  @ApiOperation({ summary: 'Get a signed URL for a public preview resource' })
  previewDownload(
    @Param('courseId', uuid) course: string,
    @Param('lessonId', uuid) lesson: string,
    @Param('resourceId', uuid) resource: string,
    @Query('disposition') disposition?: string,
  ) {
    return this.delivery.resource(
      { kind: 'preview' },
      course,
      lesson,
      resource,
      disposition === 'attachment',
    );
  }

  @Get('lessons/:lessonId')
  @RequireRoles('STUDENT')
  @RequirePermissions(Permission.AccessEnrolledLessons)
  @ApiBearerAuth()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Read a lesson as an enrolled student' })
  lesson(
    @CurrentActor() actor: Actor,
    @Param('courseId', uuid) course: string,
    @Param('lessonId', uuid) lesson: string,
  ) {
    return this.delivery.lesson({ kind: 'student', actor }, course, lesson);
  }

  @Get('lessons/:lessonId/resources/:resourceId/download')
  @RequireRoles('STUDENT')
  @RequirePermissions(Permission.AccessEnrolledLessons)
  @ApiBearerAuth()
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse(grant)
  @ApiOperation({ summary: 'Get a signed resource URL as an enrolled student' })
  download(
    @CurrentActor() actor: Actor,
    @Param('courseId', uuid) course: string,
    @Param('lessonId', uuid) lesson: string,
    @Param('resourceId', uuid) resource: string,
    @Query('disposition') disposition?: string,
  ) {
    return this.delivery.resource(
      { kind: 'student', actor },
      course,
      lesson,
      resource,
      disposition === 'attachment',
    );
  }
}

@ApiTags('course administration')
@ApiBearerAuth()
@RequireRoles('ADMIN')
@RequirePermissions(Permission.ReviewCourses)
@Controller('admin/courses/:courseId')
class ReviewMediaController {
  constructor(
    @Inject(DeliveryService) private readonly delivery: DeliveryService,
  ) {}

  @Get('lessons/:lessonId')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Read lesson content and available resources for review',
  })
  readLesson(
    @CurrentActor() actor: Actor,
    @Param('courseId', uuid) course: string,
    @Param('lessonId', uuid) lesson: string,
  ) {
    return this.delivery.lesson({ kind: 'reviewer', actor }, course, lesson);
  }

  @Get('lessons/:lessonId/resources/:resourceId/download')
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse(grant)
  @ApiOperation({
    summary: 'Get a signed resource URL for administrative review',
  })
  download(
    @CurrentActor() actor: Actor,
    @Param('courseId', uuid) course: string,
    @Param('lessonId', uuid) lesson: string,
    @Param('resourceId', uuid) resource: string,
    @Query('disposition') disposition?: string,
  ) {
    return this.delivery.resource(
      { kind: 'reviewer', actor },
      course,
      lesson,
      resource,
      disposition === 'attachment',
    );
  }
}

@Module({
  imports: [DatabaseModule, UploadsModule],
  controllers: [
    CurriculumController,
    LessonDeliveryController,
    ReviewMediaController,
  ],
  providers: [CurriculumService, DeliveryService],
})
export class LessonsModule {}
