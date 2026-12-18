import { Body, Controller, Get, Inject, Param, Post, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { CurrentUser } from '../../../common/decorators/current-user.decorator.js';
import { Roles } from '../../../common/decorators/roles.decorator.js';
import type { AuthenticatedUser } from '../../../common/guards/jwt-auth.guard.js';
import { ShipmentsService } from '../application/shipments.service.js';
import { BookingInputDto, BookingVerificationInputDto, dbId, ShipmentIdDto, ShipmentListDto, validateShipmentDto } from './shipment.dto.js';

@Roles('USER')
@Controller('shipments')
export class ShipmentsController {
  constructor(@Inject(ShipmentsService) private readonly service: ShipmentsService) {}

  @Post('bookings')
  async createBooking(@CurrentUser() user: AuthenticatedUser,
    @Body(validateShipmentDto(BookingInputDto)) input: BookingInputDto, @Res() response: Response) {
    const result = await this.service.book(user, input);
    response.status(result.status).json(result.body);
  }

  @Get()
  listShipments(@CurrentUser() user: AuthenticatedUser, @Query(validateShipmentDto(ShipmentListDto)) input: ShipmentListDto) {
    return this.service.list(user, input);
  }

  @Get(':shipmentId')
  getShipment(@CurrentUser() user: AuthenticatedUser, @Param(validateShipmentDto(ShipmentIdDto)) params: ShipmentIdDto) {
    return this.service.detail(dbId(params.shipmentId, 'shipmentId'), user);
  }

  @Get(':shipmentId/ghn-fees')
  getGhnFees(@CurrentUser() user: AuthenticatedUser, @Param(validateShipmentDto(ShipmentIdDto)) params: ShipmentIdDto) {
    return this.service.ghnFees(dbId(params.shipmentId, 'shipmentId'), user);
  }
}

@Roles('ADMIN')
@Controller('admin/shipments')
export class AdminShipmentsController {
  constructor(@Inject(ShipmentsService) private readonly service: ShipmentsService) {}

  @Get(':shipmentId')
  adminGetShipment(@Param(validateShipmentDto(ShipmentIdDto)) params: ShipmentIdDto) {
    return this.service.detail(dbId(params.shipmentId, 'shipmentId'));
  }

  @Post(':shipmentId/booking-verifications')
  async verifyUnknownBooking(@CurrentUser() user: AuthenticatedUser, @Param(validateShipmentDto(ShipmentIdDto)) params: ShipmentIdDto,
    @Body(validateShipmentDto(BookingVerificationInputDto)) input: BookingVerificationInputDto, @Res() response: Response) {
    const result = await this.service.verify(dbId(params.shipmentId, 'shipmentId'), user, input);
    response.status(result.status).json(result.body);
  }
}
