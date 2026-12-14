import { Body, Controller, Get, HttpCode, HttpStatus, Post, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { GoogleLoginDto } from '@FrameForge-api/models';
import { REFRESH_TOKEN_COOKIE, type AuthenticatedUser } from '@FrameForge-api/shared';
import { UnauthorizedException } from '@FrameForge-api/utils';
import { AuthService } from './auth.service';
import { Auth, CurrentUser, Public } from '../decorators/auth.decorator';

@Controller('auth/google')
export class GoogleAuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  async googleLogin(@Body() dto: GoogleLoginDto, @Res({ passthrough: true }) res: Response) {
    return this.authService.loginWithGoogle(dto.idToken, res);
  }

  @Public()
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  async refresh(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const token = req.cookies?.[REFRESH_TOKEN_COOKIE];
    if (!token) {
      throw new UnauthorizedException('Refresh token not found');
    }
    return this.authService.refreshAccessToken(token, res);
  }

  @Auth()
  @Get('me')
  getCurrentUser(@CurrentUser() user: AuthenticatedUser) {
    return user;
  }

  @Public()
  @Post('logout')
  @HttpCode(HttpStatus.OK)
  logout(@Res({ passthrough: true }) res: Response) {
    return this.authService.logout(res);
  }
}
