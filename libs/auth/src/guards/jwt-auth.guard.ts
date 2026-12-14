import { ExecutionContext, HttpStatus, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthGuard } from '@nestjs/passport';
import { CustomHttpException, UnauthorizedException } from '@FrameForge-api/utils';
import { IS_PUBLIC_KEY } from '../decorators/metadata.keys';

@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {
  constructor(private readonly reflector: Reflector) {
    super();
  }

  override canActivate(context: ExecutionContext) {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (isPublic === true) {
      return true;
    }

    return super.canActivate(context);
  }

  override handleRequest<TUser = unknown>(
    err: unknown,
    user: TUser | false,
    info: Error | undefined
  ): TUser {
    if (err) {
      throw err;
    }

    if (!user) {
      if (info?.name === 'TokenExpiredError') {
        throw new CustomHttpException('Token has expired', HttpStatus.UNAUTHORIZED, 'TOKEN_EXPIRED');
      }
      if (info?.name === 'JsonWebTokenError') {
        throw new CustomHttpException('Invalid token', HttpStatus.UNAUTHORIZED, 'JSON_WEB_TOKEN_ERROR');
      }
      if (info?.name === 'NotBeforeError') {
        throw new UnauthorizedException('Token is not yet valid');
      }
      throw new UnauthorizedException('Login required to access this resource');
    }

    return user;
  }
}
