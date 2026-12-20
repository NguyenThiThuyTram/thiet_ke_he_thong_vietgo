import { Inject, Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { EnvService } from '../../config/env.service.js';
import { PrismaService } from '../../database/prisma.service.js';
import { TrackingService } from './tracking.service.js';

@Injectable()
export class TrackingPollingService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(TrackingPollingService.name);
  private timer?: ReturnType<typeof setInterval>;
  private running = false;

  constructor(
    @Inject(EnvService) private readonly env: EnvService,
    @Inject(PrismaService) private readonly db: PrismaService,
    @Inject(TrackingService) private readonly tracking: TrackingService,
  ) {}

  onModuleInit() {
    if (!this.env.trackingPollingEnabled) return;
    this.timer = setInterval(() => { void this.runBatch(); }, this.env.trackingPollingSeconds * 1000);
    this.timer.unref();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  async runBatch() {
    if (this.running || !this.env.trackingPollingEnabled) return;
    const carriers: string[] = [];
    if (this.env.ghnBaseUrl.replace(/\/$/, '') === 'https://dev-online-gateway.ghn.vn'
      && this.env.ghnToken && this.env.ghnShopId) carriers.push('GHN');
    if (['https://services.giaohangtietkiem.vn', 'https://services-staging.ghtklab.com']
      .includes(this.env.ghtkBaseUrl.replace(/\/$/, '')) && this.env.ghtkToken) carriers.push('GHTK');
    if (!carriers.length) return;
    this.running = true;
    try {
      const cutoff = new Date(Date.now() - this.env.trackingPollingSeconds * 1000);
      const rows = await this.db.shipments.findMany({
        where: {
          booking_status: 'SUCCESS', carrier_tracking_code: { not: null },
          shipment_status: { notIn: ['DELIVERED', 'RETURNED', 'CANCELLED'] },
          AND: [
            { OR: [{ tracking_sync_status: null }, { tracking_sync_status: { notIn: ['DEMO', 'MANUAL'] } }] },
            { OR: [{ tracking_last_checked_at: null }, { tracking_last_checked_at: { lte: cutoff } }] },
          ],
          relation_rate_id_carrier_id: { relation_quote_attempt_id_carrier_id: {
            is_mock: false, relation_carrier_id: { carrier_code: { in: carriers } },
          } },
        },
        select: { shipment_id: true, user_id: true, relation_user_id: { select: { email: true } } },
        orderBy: [{ tracking_last_checked_at: { sort: 'asc', nulls: 'first' } }, { shipment_id: 'asc' }],
        take: 20,
      });
      for (const row of rows) {
        try {
          await this.tracking.refresh({ id: String(row.user_id), email: row.relation_user_id.email, role: 'USER' }, row.shipment_id);
        } catch {
          this.logger.warn('Không đồng bộ được vận đơn ' + row.shipment_id);
        }
      }
    } catch {
      this.logger.warn('Không tải được danh sách vận đơn cần đồng bộ');
    } finally {
      this.running = false;
    }
  }
}
