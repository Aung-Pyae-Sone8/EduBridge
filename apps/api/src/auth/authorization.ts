import {
  createParamDecorator,
  ForbiddenException,
  Inject,
  Injectable,
  SetMetadata,
  UnauthorizedException,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { isUUID } from 'class-validator';
import type { Request } from 'express';
import { PrismaService } from '../database/prisma.service.js';
import { Credentials } from './credentials.js';

export const ROLES = ['STUDENT', 'INSTRUCTOR', 'ADMIN'] as const;
export type RoleCode = (typeof ROLES)[number];
export const Permission = {
  BrowseCourses: 'courses:browse',
  Enroll: 'courses:enroll',
  AccessEnrolledLessons: 'lessons:access-enrolled',
  TakeQuizzes: 'quizzes:take',
  SubmitAssignments: 'assignments:submit',
  ViewPersonalProgress: 'progress:read-own',
  ManageOwnCourses: 'courses:manage-own',
  ManageOwnLessons: 'lessons:manage-own',
  ManageOwnQuizzes: 'quizzes:manage-own',
  ReviewOwnAssignments: 'assignments:review-own',
  ViewOwnCoursePerformance: 'analytics:read-own-course',
  ManageUsers: 'users:manage',
  ReviewCourses: 'courses:review',
  ManageCategories: 'categories:manage',
  ModerateContent: 'content:moderate',
  ViewPlatformAnalytics: 'analytics:read-platform',
} as const;
export type PermissionCode = (typeof Permission)[keyof typeof Permission];

export interface Actor {
  userId: string;
  sessionId: string;
  role: RoleCode;
  permissions: ReadonlySet<string>;
}

const PUBLIC = Symbol('public');
const ROLES_REQUIRED = Symbol('roles');
const PERMISSIONS_REQUIRED = Symbol('permissions');
export const Public = () => SetMetadata(PUBLIC, true);
export const RequireRoles = (...roles: RoleCode[]) =>
  SetMetadata(ROLES_REQUIRED, roles);
export const RequirePermissions = (...permissions: PermissionCode[]) =>
  SetMetadata(PERMISSIONS_REQUIRED, permissions);
type ActorRequest = Request & { actor?: Actor };
export const CurrentActor = createParamDecorator(
  (_: unknown, context: ExecutionContext): Actor => {
    const actor = context.switchToHttp().getRequest<ActorRequest>().actor;
    if (!actor) throw new UnauthorizedException();
    return actor;
  },
);

@Injectable()
export class AccessGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(Credentials) private readonly credentials: Credentials,
    @Inject(PrismaService) private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext) {
    const targets = [context.getHandler(), context.getClass()];
    const permissions = this.reflector.getAllAndMerge<PermissionCode[]>(
      PERMISSIONS_REQUIRED,
      targets,
    );
    const roleRequirements = this.reflector.getAll<RoleCode[]>(
      ROLES_REQUIRED,
      targets,
    );
    const isPublic = this.reflector.getAllAndOverride<boolean>(PUBLIC, targets);
    if (isPublic && !permissions.length && !roleRequirements.some(Boolean))
      return true;

    const request = context.switchToHttp().getRequest<ActorRequest>();
    const token = request
      .get('authorization')
      ?.match(/^Bearer ([A-Za-z0-9_.-]{1,2048})$/i)?.[1];
    if (!token) throw new UnauthorizedException('Access token required');
    const { userId, sessionId } = await this.credentials.verifyAccess(token);
    if (!isUUID(userId, '4') || !isUUID(sessionId, '4'))
      throw new UnauthorizedException();
    const session = await this.prisma.client.refreshSession.findFirst({
      where: {
        id: sessionId,
        userId,
        revokedAt: null,
        expiresAt: { gt: new Date() },
        device: { is: { revokedAt: null } },
        user: { disabledAt: null, emailVerifiedAt: { not: null } },
      },
      select: {
        user: {
          select: {
            role: {
              select: {
                code: true,
                permissions: {
                  select: { permission: { select: { code: true } } },
                },
              },
            },
          },
        },
      },
    });
    if (!session) throw new UnauthorizedException('Session is unavailable');
    const role = ROLES.find((value) => value === session.user.role.code);
    if (!role) throw new UnauthorizedException('Account role is unavailable');
    const granted = new Set(
      session.user.role.permissions.map(({ permission }) => permission.code),
    );
    if (
      roleRequirements.some(
        (required) => required && !required.includes(role),
      ) ||
      permissions.some((permission) => !granted.has(permission))
    ) {
      throw new ForbiddenException('Insufficient permissions');
    }
    request.actor = { userId, sessionId, role, permissions: granted };
    return true;
  }
}
