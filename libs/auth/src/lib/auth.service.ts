import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { JwtService } from '@nestjs/jwt';
import type { CookieOptions, Response } from 'express';
import { OAuth2Client, TokenPayload } from 'google-auth-library';
import { Model } from 'mongoose';
import { User, type UserDocument } from '@FrameForge-api/models';
import { AppConfigService } from '@FrameForge-api/config';
import {
  ACCESS_TOKEN_COOKIE,
  REFRESH_TOKEN_COOKIE,
  type AuthResponse,
  type JwtTokenPayload,
  type Token,
} from '@FrameForge-api/shared';
import { UnauthorizedException } from '@FrameForge-api/utils';

@Injectable()
export class AuthService {
  private readonly client: OAuth2Client;

  constructor(
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
    private readonly jwtService: JwtService,
    private readonly config: AppConfigService
  ) {
    this.client = new OAuth2Client(this.config.authConfig.clientId);
  }

  async verifyGoogleToken(idToken: string): Promise<TokenPayload> {
    let payload: TokenPayload | undefined;
    try {
      const ticket = await this.client.verifyIdToken({
        idToken,
        audience: this.config.authConfig.clientId,
      });
      payload = ticket.getPayload();
    } catch (error) {
      throw new UnauthorizedException('Invalid Google token', (error as Error).message);
    }

    if (!payload?.email || !payload.email_verified) {
      throw new UnauthorizedException('Invalid token or email not verified');
    }
    return payload;
  }

  generateTokens(user: UserDocument): Token {
    const payload: JwtTokenPayload = {
      sub: String(user._id),
      email: user.email,
      role: user.role,
    };
    const auth = this.config.authConfig;

    const accessToken = this.jwtService.sign(payload, {
      secret: auth.jwtAccessTokenSecret,
      expiresIn: auth.jwtAccessTokenExpiresIn,
    });
    const refreshToken = this.jwtService.sign(payload, {
      secret: auth.jwtRefreshTokenSecret,
      expiresIn: auth.jwtRefreshTokenExpiresIn,
    });

    return { accessToken, refreshToken };
  }

  private cookieOptions(maxAgeSeconds?: number): CookieOptions {
    const isProduction = this.config.isProduction;
    return {
      httpOnly: true,
      secure: isProduction,
      sameSite: isProduction ? 'none' : 'lax',
      path: '/',
      ...(maxAgeSeconds !== undefined && { maxAge: maxAgeSeconds * 1000 }),
    };
  }

  setCookies(res: Response, tokens: Token): void {
    const auth = this.config.authConfig;
    res.cookie(ACCESS_TOKEN_COOKIE, tokens.accessToken, this.cookieOptions(auth.jwtAccessTokenExpiresIn));
    res.cookie(REFRESH_TOKEN_COOKIE, tokens.refreshToken, this.cookieOptions(auth.jwtRefreshTokenExpiresIn));
  }

  async loginWithGoogle(idToken: string, res: Response): Promise<AuthResponse> {
    const googlePayload = await this.verifyGoogleToken(idToken);
    const { email, name, sub: googleId } = googlePayload;

    if (!email || !googleId) {
      throw new UnauthorizedException('Missing required user information');
    }

    let user = await this.userModel.findOne({ email: email.toLowerCase() }).exec();

    if (!user) {
      user = await this.userModel.create({
        name: name || email.split('@')[0],
        email,
        googleId,
        lastLogin: new Date(),
        isActive: true,
      });
    } else {
      if (!user.isActive) {
        throw new UnauthorizedException('Account is temporarily disabled');
      }
      user.lastLogin = new Date();
      await user.save();
    }

    const tokens = this.generateTokens(user);
    this.setCookies(res, tokens);

    return {
      accessToken: tokens.accessToken,
      user: {
        id: String(user._id),
        email: user.email,
        name: user.name,
        role: user.role,
      },
    };
  }

  logout(res: Response): { message: string } {
    res.clearCookie(ACCESS_TOKEN_COOKIE, this.cookieOptions());
    res.clearCookie(REFRESH_TOKEN_COOKIE, this.cookieOptions());
    return { message: 'Logged out successfully' };
  }

  async refreshAccessToken(refreshToken: string, res: Response): Promise<{ accessToken: string }> {
    const auth = this.config.authConfig;
    let payload: JwtTokenPayload;

    try {
      payload = this.jwtService.verify<JwtTokenPayload>(refreshToken, {
        secret: auth.jwtRefreshTokenSecret,
      });
    } catch (error) {
      throw new UnauthorizedException('Invalid or expired refresh token', (error as Error).message);
    }

    const user = await this.userModel.findById(payload.sub).exec();
    if (!user) {
      throw new UnauthorizedException('User no longer exists');
    }
    if (!user.isActive) {
      throw new UnauthorizedException('User account is temporarily disabled');
    }

    const newPayload: JwtTokenPayload = {
      sub: String(user._id),
      email: user.email,
      role: user.role,
    };

    const accessToken = this.jwtService.sign(newPayload, {
      secret: auth.jwtAccessTokenSecret,
      expiresIn: auth.jwtAccessTokenExpiresIn,
    });

    res.cookie(ACCESS_TOKEN_COOKIE, accessToken, this.cookieOptions(auth.jwtAccessTokenExpiresIn));
    return { accessToken };
  }
}
