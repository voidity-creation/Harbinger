import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { AuthUser } from './auth.types';

/** Lets a request through only if it carries a valid "Authorization: Bearer <token>" header. */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(private readonly jwt: JwtService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest();
    const header: string | undefined = req.headers['authorization'];
    if (!header || !header.startsWith('Bearer ')) {
      throw new UnauthorizedException('Please log in first');
    }
    try {
      const payload = await this.jwt.verifyAsync<AuthUser>(header.slice(7));
      req.user = payload; // available later via @CurrentUser()
      return true;
    } catch {
      throw new UnauthorizedException('Your session has expired. Please log in again');
    }
  }
}
