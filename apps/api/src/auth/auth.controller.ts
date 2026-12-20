import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Inject,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import {
  ApiAcceptedResponse,
  ApiBearerAuth,
  ApiBody,
  ApiExtraModels,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiOperation,
  ApiProperty,
  ApiPropertyOptional,
  ApiResponse,
  ApiTags,
  ApiUnauthorizedResponse,
  getSchemaPath,
} from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { PaginationQueryDto } from '../common/query.js';
import { AccountsService } from './accounts.service.js';
import {
  AccountListQueryDto,
  AccountStatusDto,
  EmailDto,
  LoginDto,
  NewPasswordDto,
  ProfileDto,
  ProvisionInstructorDto,
  RefreshDto,
  RegistrationDto,
  VerifyEmailDto,
} from './auth.dto.js';
import {
  CurrentActor,
  Permission,
  Public,
  RequirePermissions,
  RequireRoles,
  type Actor,
} from './authorization.js';
import { AuthLimit, AuthRateLimit } from './rate-limit.js';
import { RefreshTransport } from './refresh-transport.js';
import { SessionsService } from './sessions.service.js';

class SessionTokens {
  @ApiProperty()
  accessToken!: string;

  @ApiProperty({ enum: ['Bearer'] })
  tokenType!: string;

  @ApiProperty({ description: 'Access token lifetime in seconds' })
  expiresIn!: number;

  @ApiPropertyOptional({ description: 'Returned only in token transport' })
  refreshToken?: string;

  @ApiProperty({ format: 'date-time' })
  refreshExpiresAt!: string;
}

const tokenResponse = {
  schema: {
    type: 'object',
    required: ['data'],
    properties: {
      data: { $ref: getSchemaPath(SessionTokens) },
    },
  },
};
const accepted = { accepted: true } as const;

@ApiTags('authentication')
@ApiExtraModels(SessionTokens)
@ApiResponse({ status: 429, description: 'Authentication rate limit exceeded' })
@UseGuards(AuthRateLimit)
@Controller('auth')
export class AuthController {
  constructor(
    @Inject(AccountsService) private readonly accounts: AccountsService,
    @Inject(SessionsService) private readonly sessions: SessionsService,
    @Inject(RefreshTransport) private readonly transport: RefreshTransport,
  ) {}

  @Public()
  @Post('register')
  @HttpCode(202)
  @Header('Cache-Control', 'no-store')
  @AuthLimit('register', 8, 3)
  @ApiOperation({
    summary: 'Register a student and request an email verification code',
  })
  @ApiAcceptedResponse({ description: 'Registration request accepted' })
  async register(@Body() input: RegistrationDto) {
    await this.accounts.register(input);
    return accepted;
  }

  @Public()
  @Post('resend-verification')
  @HttpCode(202)
  @Header('Cache-Control', 'no-store')
  @AuthLimit('resend', 8, 3)
  @ApiOperation({
    summary:
      'Resend a verification or instructor invitation code when eligible',
  })
  @ApiAcceptedResponse({ description: 'Email request accepted' })
  async resend(@Body() input: EmailDto) {
    await this.accounts.resendVerification(input.email);
    return accepted;
  }

  @Public()
  @Post('verify-email')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @AuthLimit('verify', 15)
  @ApiOperation({
    summary:
      'Verify a student email with the code and original registration password',
  })
  async verifyEmail(@Body() input: VerifyEmailDto) {
    await this.accounts.completeChallenge(
      'VERIFY_EMAIL',
      input.token,
      input.password,
    );
    return { verified: true };
  }

  @Public()
  @Post('accept-invitation')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @AuthLimit('invite', 15)
  @ApiOperation({
    summary: 'Accept an instructor invitation and set the account password',
  })
  async acceptInvitation(@Body() input: NewPasswordDto) {
    await this.accounts.completeChallenge(
      'INSTRUCTOR_INVITE',
      input.token,
      input.password,
    );
    return { verified: true };
  }

  @Public()
  @Post('forgot-password')
  @HttpCode(202)
  @Header('Cache-Control', 'no-store')
  @AuthLimit('forgot', 8, 3)
  @ApiOperation({ summary: 'Request a password reset code' })
  @ApiAcceptedResponse({ description: 'Email request accepted' })
  async forgot(@Body() input: EmailDto) {
    await this.accounts.forgotPassword(input.email);
    return accepted;
  }

  @Public()
  @Post('reset-password')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @AuthLimit('reset', 15)
  @ApiOperation({
    summary:
      'Consume a reset code, set a new password and revoke existing sessions',
  })
  async reset(@Body() input: NewPasswordDto) {
    await this.accounts.completeChallenge(
      'RESET_PASSWORD',
      input.token,
      input.password,
    );
    return { reset: true };
  }

  @Public()
  @Post('login')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @AuthLimit('login', 30, 8)
  @ApiOperation({
    summary: 'Authenticate a verified account and start a device session',
  })
  @ApiOkResponse(tokenResponse)
  @ApiUnauthorizedResponse({
    description: 'Invalid credentials or unavailable account',
  })
  async login(
    @Body() input: LoginDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    if (input.transport === 'cookie') this.transport.requireWebOrigin(request);
    const tokens = await this.sessions.login(input);
    return this.transport.respond(response, input.transport, tokens);
  }

  @Public()
  @Post('refresh')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @AuthLimit('refresh', 90)
  @ApiOperation({
    summary:
      'Rotate one refresh credential from the body or the browser cookie',
  })
  @ApiBody({ type: RefreshDto, required: false })
  @ApiOkResponse(tokenResponse)
  @ApiUnauthorizedResponse({
    description: 'Invalid, expired, revoked or replayed refresh credential',
  })
  async refresh(
    @Body() input: RefreshDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    const { token, transport } = this.transport.read(
      request,
      input?.refreshToken,
    );
    const tokens = await this.sessions.refresh(token);
    return this.transport.respond(response, transport, tokens);
  }

  @Post('logout')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Revoke the current session' })
  async logout(
    @CurrentActor() actor: Actor,
    @Res({ passthrough: true }) response: Response,
  ) {
    await this.sessions.revoke(actor, actor.sessionId);
    this.transport.clear(response);
    return { revoked: true };
  }
}

@ApiTags('account')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'A valid account session is required' })
@Controller('me')
export class AccountController {
  constructor(
    @Inject(AccountsService) private readonly accounts: AccountsService,
    @Inject(SessionsService) private readonly sessions: SessionsService,
  ) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Read the signed-in account profile' })
  profile(@CurrentActor() actor: Actor) {
    return this.accounts.profile(actor);
  }

  @Patch()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Update the signed-in account display name' })
  update(@CurrentActor() actor: Actor, @Body() input: ProfileDto) {
    return this.accounts.updateProfile(actor, input.displayName);
  }

  @Get('sessions')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'List the signed-in account active sessions' })
  listSessions(
    @CurrentActor() actor: Actor,
    @Query() query: PaginationQueryDto,
  ) {
    return this.sessions.list(actor, query);
  }

  @Delete('sessions/:id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Revoke one owned session' })
  revokeSession(
    @CurrentActor() actor: Actor,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
  ) {
    return this.sessions.revoke(actor, id);
  }

  @Get('devices')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'List the signed-in account devices' })
  listDevices(
    @CurrentActor() actor: Actor,
    @Query() query: PaginationQueryDto,
  ) {
    return this.sessions.devices(actor, query);
  }

  @Delete('devices/:id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Revoke one owned device and its sessions' })
  revokeDevice(
    @CurrentActor() actor: Actor,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
  ) {
    return this.sessions.revokeDevice(actor, id);
  }
}

@ApiTags('account administration')
@ApiBearerAuth()
@ApiForbiddenResponse({
  description: 'Administrator account-management permission required',
})
@RequireRoles('ADMIN')
@RequirePermissions(Permission.ManageUsers)
@UseGuards(AuthRateLimit)
@Controller('admin/users')
export class AccountAdminController {
  constructor(
    @Inject(AccountsService) private readonly accounts: AccountsService,
  ) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'List accounts or find an account by email' })
  list(@Query() query: AccountListQueryDto) {
    return this.accounts.listAccounts(query);
  }

  @Post('instructors')
  @Header('Cache-Control', 'no-store')
  @AuthLimit('provision', 15)
  @ApiOperation({
    summary: 'Provision an instructor and send a single-use invitation',
  })
  provision(
    @CurrentActor() actor: Actor,
    @Body() input: ProvisionInstructorDto,
  ) {
    return this.accounts.provisionInstructor(actor, input);
  }

  @Patch(':id/status')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Activate or deactivate an account with an audit reason',
  })
  status(
    @CurrentActor() actor: Actor,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() input: AccountStatusDto,
  ) {
    return this.accounts.setStatus(actor, id, input);
  }
}
