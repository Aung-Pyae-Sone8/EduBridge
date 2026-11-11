import {
  Controller,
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
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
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
import { EnrollmentsService } from './enrollments.service.js';

@ApiTags('enrollments')
@ApiBearerAuth()
@RequireRoles('STUDENT')
@Controller()
class EnrollmentsController {
  constructor(
    @Inject(EnrollmentsService) private readonly service: EnrollmentsService,
  ) {}

  @Post('courses/:courseId/enrollment')
  @HttpCode(200)
  @RequirePermissions(Permission.Enroll)
  @ApiOperation({
    summary: 'Enroll in a published course or return the existing enrollment',
  })
  enroll(@CurrentActor() actor: Actor, @Param('courseId', uuid) id: string) {
    return this.service.enroll(actor, id);
  }

  @Get('courses/:courseId/enrollment')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions(Permission.ViewPersonalProgress)
  @ApiOperation({
    summary: 'Read your course enrollment and lesson completion',
  })
  detail(@CurrentActor() actor: Actor, @Param('courseId', uuid) id: string) {
    return this.service.detail(actor, id);
  }

  @Get('me/enrollments')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions(Permission.ViewPersonalProgress)
  @ApiOperation({
    summary: 'List your enrolled courses with completion status',
  })
  list(@CurrentActor() actor: Actor, @Query() query: PaginationQueryDto) {
    return this.service.list(actor, query);
  }

  @Put('courses/:courseId/lessons/:lessonId/completion')
  @RequirePermissions(
    Permission.AccessEnrolledLessons,
    Permission.ViewPersonalProgress,
  )
  @ApiOperation({
    summary: 'Record lesson completion once and return course completion',
  })
  complete(
    @CurrentActor() actor: Actor,
    @Param('courseId', uuid) id: string,
    @Param('lessonId', uuid) lesson: string,
  ) {
    return this.service.complete(actor, id, lesson);
  }
}
@Module({
  imports: [DatabaseModule],
  controllers: [EnrollmentsController],
  providers: [EnrollmentsService],
})
export class EnrollmentsModule {}
