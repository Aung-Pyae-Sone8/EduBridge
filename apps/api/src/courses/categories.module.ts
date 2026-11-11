import { requireActiveActor } from '../auth/account-lock.js';
import {
  Body,
  ConflictException,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Injectable,
  Module,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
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
import { paginated, pagination, PaginationQueryDto } from '../common/query.js';
import { DatabaseModule } from '../database/database.module.js';
import { PrismaService } from '../database/prisma.service.js';
import { mapConstraint, requireChanges } from './course-access.js';
import { TaxonomyDto, TaxonomyPatchDto, uuid } from './course.dto.js';

@Injectable()
class TaxonomyService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  list(query: PaginationQueryDto, kind: 'category' | 'topic') {
    return this.prisma.transaction(
      async (tx) => {
        const args = {
          ...pagination(query),
          orderBy: { slug: 'asc' as const },
        };
        const items =
          kind === 'category'
            ? await tx.courseCategory.findMany(args)
            : await tx.topic.findMany(args);
        const total =
          kind === 'category'
            ? await tx.courseCategory.count()
            : await tx.topic.count();
        return paginated(items, total, query);
      },
      { isolationLevel: 'RepeatableRead' },
    );
  }

  create(actor: Actor, input: TaxonomyDto, kind: 'category' | 'topic') {
    return mapConstraint(() =>
      this.prisma.transaction(async (tx) => {
        await requireActiveActor(tx, actor);
        return kind === 'category'
          ? tx.courseCategory.create({ data: input })
          : tx.topic.create({ data: input });
      }),
    );
  }

  update(actor: Actor, id: string, input: TaxonomyPatchDto) {
    requireChanges(input);
    return mapConstraint(() =>
      this.prisma.transaction(async (tx) => {
        await requireActiveActor(tx, actor);
        const [updated] = await tx.courseCategory.updateManyAndReturn({
          where: { id },
          data: input,
        });
        if (!updated) throw new NotFoundException('Category not found');
        return updated;
      }),
    );
  }

  delete(actor: Actor, id: string) {
    return mapConstraint(() =>
      this.prisma.transaction(async (tx) => {
        await requireActiveActor(tx, actor);
        const category = await tx.$queryRaw<{ id: string }[]>`
          SELECT "id" FROM "CourseCategory" WHERE "id" = ${id}::uuid FOR UPDATE
        `;
        if (!category.length) throw new NotFoundException('Category not found');
        if (
          await tx.course.findFirst({
            where: { categoryId: id },
            select: { id: true },
          })
        ) {
          throw new ConflictException('Category is in use');
        }
        await tx.courseCategory.delete({ where: { id } });
      }),
    );
  }
}

@ApiTags('course taxonomy')
@Public()
@Controller()
class TaxonomyController {
  constructor(
    @Inject(TaxonomyService) private readonly taxonomy: TaxonomyService,
  ) {}

  @Get('categories')
  @ApiOperation({
    summary: 'List course categories and their catalog filter slugs',
  })
  categories(@Query() query: PaginationQueryDto) {
    return this.taxonomy.list(query, 'category');
  }

  @Get('topics')
  @ApiOperation({ summary: 'List course topic tags' })
  topics(@Query() query: PaginationQueryDto) {
    return this.taxonomy.list(query, 'topic');
  }
}

@ApiTags('course taxonomy administration')
@ApiBearerAuth()
@RequireRoles('ADMIN')
@RequirePermissions(Permission.ManageCategories)
@Controller('admin')
class AdminTaxonomyController {
  constructor(
    @Inject(TaxonomyService) private readonly taxonomy: TaxonomyService,
  ) {}

  @Post('categories')
  @ApiOperation({ summary: 'Create a category' })
  create(@CurrentActor() actor: Actor, @Body() input: TaxonomyDto) {
    return this.taxonomy.create(actor, input, 'category');
  }

  @Patch('categories/:id')
  @ApiOperation({ summary: 'Update a category' })
  update(
    @CurrentActor() actor: Actor,
    @Param('id', uuid) id: string,
    @Body() input: TaxonomyPatchDto,
  ) {
    return this.taxonomy.update(actor, id, input);
  }

  @Delete('categories/:id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete an unused category' })
  delete(@CurrentActor() actor: Actor, @Param('id', uuid) id: string) {
    return this.taxonomy.delete(actor, id);
  }

  @Post('topics')
  @ApiOperation({ summary: 'Create a topic tag' })
  topic(@CurrentActor() actor: Actor, @Body() input: TaxonomyDto) {
    return this.taxonomy.create(actor, input, 'topic');
  }
}

@Module({
  imports: [DatabaseModule],
  controllers: [TaxonomyController, AdminTaxonomyController],
  providers: [TaxonomyService],
})
export class CategoriesModule {}
