import { Body, Controller, Get, HttpCode, Inject, Post, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Transform } from 'class-transformer';
import { IsEmail, IsOptional, IsString, Length, MaxLength } from 'class-validator';
import { ContractPipe } from '../../common/pipes/contract-validation.js';
import { Prisma } from '../../../generated/prisma/client.js';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { Public } from '../../common/decorators/public.decorator.js';
import { ApiException } from '../../common/filters/api-exception.filter.js';
import type { AuthenticatedUser } from '../../common/guards/jwt-auth.guard.js';
import { PrismaService } from '../../database/prisma.service.js';
import { hashPassword, verifyPassword } from './password.js';

class LoginInput {
  @Transform(({ value }) => typeof value === 'string' ? value.trim().toLowerCase() : value)
  @IsEmail()
  @MaxLength(255)
  email!: string;

  @IsString()
  @Length(1, 128)
  password!: string;
}

class RegisterInput extends LoginInput {
  @Transform(({ value }) => typeof value === 'string' ? value.trim() : value)
  @IsString()
  @Length(1, 100)
  fullName!: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  phone?: string;
}

const userFields = { user_id: true, full_name: true, email: true, phone: true, role: true } as const;

function serializeUser(row: Prisma.UsersGetPayload<{ select: typeof userFields }>) {
  return { id: row.user_id.toString(), fullName: row.full_name, email: row.email, phone: row.phone, role: row.role };
}

@Controller()
export class AuthController {
  constructor(
    @Inject(PrismaService) private readonly db: PrismaService,
    @Inject(JwtService) private readonly jwt: JwtService,
  ) {}

  @Public()
  @Post('auth/register')
  async register(@Body(new ContractPipe(RegisterInput)) input: RegisterInput) {
    const passwordHash = await hashPassword(input.password);
    try {
      const row = await this.db.users.create({
        data: { email: input.email, full_name: input.fullName, phone: input.phone?.trim() || null, password_hash: passwordHash },
        select: userFields,
      });
      return serializeUser(row);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ApiException(409, 'CONFLICT', 'Email đã được đăng ký');
      }
      throw error;
    }
  }

  @Public()
  @Post('auth/login')
  @HttpCode(200)
  async login(@Body(new ContractPipe(LoginInput)) input: LoginInput) {
    const row = await this.db.users.findUnique({ where: { email: input.email }, select: { ...userFields, password_hash: true } });
    const valid = await verifyPassword(input.password, row?.password_hash);
    if (!row || !valid || (row.role !== 'USER' && row.role !== 'ADMIN')) {
      throw new ApiException(401, 'INVALID_CREDENTIALS', 'Email hoặc mật khẩu không đúng');
    }
    const accessToken = await this.jwt.signAsync({ sub: row.user_id.toString() });
    return { accessToken, tokenType: 'Bearer', user: serializeUser(row), expiresInSeconds: 3600 };
  }

  @Post('auth/logout')
  @HttpCode(204)
  logout() {}

  @Get('users/me')
  async getMe(@CurrentUser() actor: AuthenticatedUser) {
    const row = await this.db.users.findUnique({ where: { user_id: BigInt(actor.id) }, select: userFields });
    if (!row) throw new UnauthorizedException();
    return serializeUser(row);
  }
}
