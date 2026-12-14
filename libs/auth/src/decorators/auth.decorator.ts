import {
  applyDecorators,
  createParamDecorator,
  ExecutionContext,
  SetMetadata,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import type { UserRole } from '@FrameForge-api/models';
import type { AuthenticatedUser, RequestWithUser } from '@FrameForge-api/shared';
import { JwtAuthGuard } from '../guards/jwt-auth.guard';
import { RoleGuard } from '../guards/role.guard';

import { IS_PUBLIC_KEY, ROLE_KEY } from './metadata.keys';
export { IS_PUBLIC_KEY, ROLE_KEY };

export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

export const Roles = (...roles: UserRole[]) => {
  if (!roles || roles.length === 0) {
    throw new Error('Roles decorator requires at least one role');
  }
  return SetMetadata(ROLE_KEY, roles);
};

export const Auth = (...roles: UserRole[]) => {
  const invalidRoles = roles.filter((role) => typeof role !== 'string' || !role);
  if (invalidRoles.length > 0) {
    throw new Error(`Invalid role provided: ${invalidRoles.join(', ')}`);
  }

  if (roles.length === 0) {
    return applyDecorators(UseGuards(JwtAuthGuard));
  }

  return applyDecorators(UseGuards(JwtAuthGuard, RoleGuard), Roles(...roles));
};

export const CurrentUser = createParamDecorator(
  (data: keyof AuthenticatedUser | undefined, ctx: ExecutionContext) => {
    const request = ctx.switchToHttp().getRequest<RequestWithUser>();
    const user = request.user;

    if (!user || !user.id || !user.email || !user.role) {
      throw new UnauthorizedException('Login required to access this resource');
    }

    return data ? user[data] : user;
  }
);
