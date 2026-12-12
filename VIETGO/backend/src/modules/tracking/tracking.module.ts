import { Controller, Get, HttpCode, Inject, Module, Param, Post, Query } from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import type { AuthenticatedUser } from '../../common/guards/jwt-auth.guard.js';
import { ContractPipe, PageQuery } from '../../common/pipes/contract-validation.js';
import { dbId, ShipmentIdDto, validateShipmentDto } from '../shipments/presentation/shipment.dto.js';
import { TrackingService } from './tracking.service.js';

@Roles('USER')
@Controller('shipments/:shipmentId')
class TrackingController {
  constructor(@Inject(TrackingService) private readonly tracking: TrackingService) {}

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

  @Get('cod')
  getCod(@CurrentUser() user: AuthenticatedUser, @Param(validateShipmentDto(ShipmentIdDto)) params: ShipmentIdDto) {
    return this.tracking.cod(user, dbId(params.shipmentId, 'shipmentId'));
  }
}

@Module({ controllers: [TrackingController], providers: [TrackingService] })
export class TrackingModule {}
