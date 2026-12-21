import { Body, Controller, Get, HttpCode, Inject, Module, Param, Post, Query } from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import type { AuthenticatedUser } from '../../common/guards/jwt-auth.guard.js';
import { CarrierIntegrationModule } from '../../integrations/carriers/carrier-integration.module.js';
import { ContractPipe, PageQuery } from '../../common/pipes/contract-validation.js';
import { dbId, ShipmentIdDto, validateShipmentDto } from '../shipments/presentation/shipment.dto.js';
import { TrackingService } from './tracking.service.js';
import { CodService } from './cod.service.js';
import { TrackingControlService } from './tracking-control.service.js';
import { TrackingPollingService } from './tracking-polling.service.js';
import { TrackingReviewController } from './tracking-review.controller.js';

@Roles('USER')
@Controller('shipments/:shipmentId')
class TrackingController {
  constructor(@Inject(TrackingService) private readonly tracking: TrackingService,
    @Inject(TrackingControlService) private readonly control: TrackingControlService,
    @Inject(CodService) private readonly cod: CodService) {}

  @Get('tracking')
  getTracking(@CurrentUser() user: AuthenticatedUser, @Param(validateShipmentDto(ShipmentIdDto)) params: ShipmentIdDto) {
    return this.tracking.summary(user, dbId(params.shipmentId, 'shipmentId'));
  }

  @Get('tracking/events')
  getEvents(@CurrentUser() user: AuthenticatedUser, @Param(validateShipmentDto(ShipmentIdDto)) params: ShipmentIdDto,
    @Query(new ContractPipe(PageQuery)) query: PageQuery) {
    return this.tracking.events(user, dbId(params.shipmentId, 'shipmentId'), query.page ?? 1, query.pageSize ?? 20);
  }

  @Post('tracking/refresh')
  @HttpCode(200)
  refresh(@CurrentUser() user: AuthenticatedUser, @Param(validateShipmentDto(ShipmentIdDto)) params: ShipmentIdDto) {
    return this.tracking.refresh(user, dbId(params.shipmentId, 'shipmentId'));
  }

  @Post('tracking/manual-status')
  updateStatus(@CurrentUser() user: AuthenticatedUser, @Param(validateShipmentDto(ShipmentIdDto)) params: ShipmentIdDto,
    @Body('status') status: unknown, @Body('details') details: unknown) {
    return this.control.update(user, dbId(params.shipmentId, 'shipmentId'), status, details);
  }

  @Post('tracking/manual-cod-status')
  @HttpCode(200)
  updateDemoCod(@CurrentUser() user: AuthenticatedUser, @Param(validateShipmentDto(ShipmentIdDto)) params: ShipmentIdDto,
    @Body('status') status: unknown) {
    return this.control.updateDemoCod(user, dbId(params.shipmentId, 'shipmentId'), status);
  }

  @Get('cod')
  getCod(@CurrentUser() user: AuthenticatedUser, @Param(validateShipmentDto(ShipmentIdDto)) params: ShipmentIdDto) {
    return this.cod.get(user, dbId(params.shipmentId, 'shipmentId'));
  }
}

@Roles('USER')
@Controller('tracking/control')
class TrackingControlController {
  constructor(@Inject(TrackingControlService) private readonly control: TrackingControlService) {}

  @Get()
  availability() {
    return this.control.availability();
  }

  @Post('sample')
  createSample(@CurrentUser() user: AuthenticatedUser) {
    return this.control.createSample(user);
  }

  @Get('shipments')
  list(@CurrentUser() user: AuthenticatedUser, @Query(new ContractPipe(PageQuery)) query: PageQuery) {
    return this.control.list(user, query.page ?? 1, query.pageSize ?? 20);
  }
}

@Module({ imports: [CarrierIntegrationModule], controllers: [TrackingController, TrackingControlController, TrackingReviewController],
  providers: [TrackingService, TrackingControlService, CodService, TrackingPollingService] })
export class TrackingModule {}
