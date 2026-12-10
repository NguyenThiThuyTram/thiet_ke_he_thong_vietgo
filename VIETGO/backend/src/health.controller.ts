import { Controller, Get, Inject } from '@nestjs/common';
import { Public } from './common/decorators/public.decorator.js';
import { ApiException } from './common/filters/api-exception.filter.js';
import { PrismaService } from './database/prisma.service.js';

@Controller('health')
export class HealthController {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  @Public()
  @Get()
  async check(): Promise<{ status: 'ok'; database: 'up' }> {
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      return { status: 'ok', database: 'up' };
    } catch {
      throw new ApiException(503, 'DATABASE_UNAVAILABLE', 'Database chưa sẵn sàng');
    }
  }
}
