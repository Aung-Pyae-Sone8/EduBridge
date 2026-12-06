import {
  Controller,
  Header,
  Inject,
  Module,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiOperation,
  ApiProperty,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { IsString, Length, Matches } from 'class-validator';
import { lessonMediaTypes } from '@edubridge/shared-types';
import type { Request } from 'express';
import {
  CurrentActor,
  Permission,
  RequirePermissions,
  RequireRoles,
  type Actor,
} from '../auth/authorization.js';
import { DatabaseModule } from '../database/database.module.js';
import { MediaStorage } from './media-storage.js';
import { UploadsService } from './uploads.service.js';

export class UploadQuery {
  @ApiProperty({
    description: 'Original file name without a path',
    maxLength: 255,
  })
  @IsString()
  @Length(1, 255)
  @Matches(/^[^/\\\p{Cc}]+$/u)
  fileName!: string;
}

@ApiTags('media')
@ApiBearerAuth()
@RequireRoles('INSTRUCTOR')
@RequirePermissions(Permission.ManageOwnLessons)
@Controller('uploads')
class UploadsController {
  constructor(
    @Inject(UploadsService) private readonly uploads: UploadsService,
  ) {}

  @Post()
  @Header('Cache-Control', 'no-store')
  @ApiConsumes(...lessonMediaTypes)
  @ApiBody({ schema: { type: 'string', format: 'binary' } })
  @ApiOperation({
    summary: 'Upload a private asset as a raw binary body with Content-Length',
  })
  @ApiResponse({
    status: 413,
    description: 'File exceeds the media size limit',
  })
  @ApiResponse({
    status: 415,
    description: 'Unsupported file type or file signature',
  })
  upload(
    @CurrentActor() actor: Actor,
    @Query() query: UploadQuery,
    @Req() request: Request,
  ) {
    return this.uploads.upload(actor, query.fileName, request);
  }
}
@Module({
  imports: [DatabaseModule],
  controllers: [UploadsController],
  providers: [MediaStorage, UploadsService],
  exports: [MediaStorage, UploadsService],
})
export class UploadsModule {}
