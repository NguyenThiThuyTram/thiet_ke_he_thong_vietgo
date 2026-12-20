import { IsDateString, IsIn, IsString, Matches, MaxLength, MinLength } from 'class-validator';
import { OptionalField, PageQuery, TrimText } from '../../common/pipes/contract-validation.js';

class CarrierQuery extends PageQuery {
  @OptionalField() @IsIn(['GHN', 'GHTK'])
  carrier?: string;
}

export class ShipmentQuery extends CarrierQuery {
  @OptionalField() @TrimText() @IsString() @MinLength(1) @MaxLength(200)
  q?: string;

  @OptionalField() @IsIn(['PENDING', 'UNKNOWN', 'SUCCESS', 'FAILED'])
  bookingStatus?: string;

  @OptionalField() @IsIn(['WAITING_PICKUP', 'PICKED_UP', 'IN_TRANSIT', 'OUT_FOR_DELIVERY', 'DELIVERY_FAILED',
    'REDELIVERY', 'RETURNING', 'NEEDS_ATTENTION', 'DELIVERED', 'RETURNED', 'CANCELLED'])
  shipmentStatus?: string;
}

export class IssueQuery extends CarrierQuery {
  @OptionalField() @TrimText() @IsString() @MinLength(1) @MaxLength(200)
  q?: string;

  @OptionalField() @IsIn(['QUOTE', 'BOOKING', 'TRACKING', 'COMPLAINT'])
  operation?: string;

  @OptionalField() @IsIn(['ERROR', 'TIMEOUT', 'UNKNOWN'])
  type?: string;

  @OptionalField() @IsIn(['asc', 'desc'])
  sort?: string;

  @OptionalField() @Matches(/^[1-9]\d{3}-\d{2}-\d{2}$/) @IsDateString({ strict: true })
  from?: string;

  @OptionalField() @Matches(/^[1-9]\d{3}-\d{2}-\d{2}$/) @IsDateString({ strict: true })
  to?: string;
}
