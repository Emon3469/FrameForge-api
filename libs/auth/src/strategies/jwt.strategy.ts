import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { PassportStrategy } from '@nestjs/passport';
import type { Request } from 'express';
import { Model } from 'mongoose';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { User, type UserDocument } from '@FrameForge-api/models';
import { AppConfigService } from '@FrameForge-api/config';
import {
  ACCESS_TOKEN_COOKIE,
  type AuthenticatedUser,
  type JwtTokenPayload,
} from '@FrameForge-api/shared';
import { UnauthorizedException } from '@FrameForge-api/utils';

function extractJwtFromCookie(req: Request): string | null {
  const token = req?.cookies?.[ACCESS_TOKEN_COOKIE];
  return typeof token === 'string' && token.trim().length > 0 ? token : null;
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy, 'jwt') {
  constructor(
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
    config: AppConfigService
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromExtractors([
        ExtractJwt.fromAuthHeaderAsBearerToken(),
        extractJwtFromCookie,
      ]),
      ignoreExpiration: false,
      secretOrKey: config.authConfig.jwtAccessTokenSecret,
    });
  }

  async validate(payload: JwtTokenPayload): Promise<AuthenticatedUser> {
    const user = await this.userModel.findById(payload.sub).lean().exec();

    if (!user) {
      throw new UnauthorizedException('User no longer exists');
    }
    if (!user.isActive) {
      throw new UnauthorizedException('Account is temporarily disabled');
    }

    return {
      id: String(user._id),
      email: user.email,
      name: user.name,
      role: user.role,
    };
  }
}
