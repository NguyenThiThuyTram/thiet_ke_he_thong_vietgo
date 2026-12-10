import { CanActivate, ExecutionContext, Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import type { Request } from 'express';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator.js';
import type { Role } from '../decorators/roles.decorator.js';
import { PrismaService } from '../../database/prisma.service.js';

export interface AuthenticatedUser {
  id: string;
  role: Role;
  email: string;
}

interface AccessClaims {
  sub?: unknown;
  iat?: unknown;
  exp?: unknown;
}

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(JwtService) private readonly jwt: JwtService,
    @Inject(PrismaService) private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(), context.getClass(),
    ]);
    if (isPublic) return true;

    const request = context.switchToHttp().getRequest<Request & { user?: AuthenticatedUser }>();
    const match = /^Bearer\s+([^\s]+)$/i.exec(request.headers.authorization ?? '');
    if (!match) throw new UnauthorizedException();

    let claims: AccessClaims;
    try {
      claims = await this.jwt.verifyAsync<AccessClaims>(match[1], {
        issuer: 'vietgo', audience: 'vietgo-api',
      });
    } catch {
      throw new UnauthorizedException();
    }
    if (typeof claims.sub !== 'string' || !/^-?[0-9]+$/.test(claims.sub)
      || typeof claims.iat !== 'number' || typeof claims.exp !== 'number'
      || claims.exp - claims.iat > 3600) {
      throw new UnauthorizedException();
    }

    const account = await this.prisma.users.findUnique({
      where: { user_id: BigInt(claims.sub) },
      select: { user_id: true, email: true, role: true },
    });
    if (!account || (account.role !== 'USER' && account.role !== 'ADMIN')) {
      throw new UnauthorizedException();
    }
    request.user = { id: account.user_id.toString(), email: account.email, role: account.role };
    return true;
  }
}
