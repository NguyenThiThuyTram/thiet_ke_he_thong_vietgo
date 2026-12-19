import { ValidationPipe } from '@nestjs/common';
import { Transform } from 'class-transformer';
import { IsDateString, IsIn, IsInt, IsString, IsUUID, Matches, Max, MaxLength, Min, ValidateIf } from 'class-validator';
import { ApiException } from '../../../common/filters/api-exception.filter.js';

export const carrierCodes = ['GHN', 'GHTK'] as const;
export const shipmentStatuses = [
  'WAITING_PICKUP', 'PICKED_UP', 'IN_TRANSIT', 'OUT_FOR_DELIVERY', 'DELIVERY_FAILED',
  'REDELIVERY', 'RETURNING', 'NEEDS_ATTENTION', 'DELIVERED', 'RETURNED', 'CANCELLED',
] as const;

const dbIdPattern = /^-?[0-9]+$/;
const whenPresent = (_object: object, value: unknown) => value !== undefined;
const decimalQuery = ({ value }: { value: unknown }) => typeof value === 'string' && /^[0-9]+$/.test(value) ? Number(value) : value;

export const invalid = (field: string, reason: string) => new ApiException(400, 'VALIDATION_ERROR', 'Dữ liệu không hợp lệ', [{ field, reason }]);

export function dbId(value: string, field: string): bigint {
  if (!dbIdPattern.test(value)) throw invalid(field, 'ID phải là chuỗi số nguyên thập phân');
  const parsed = BigInt(value);
  if (BigInt.asIntN(64, parsed) !== parsed) throw invalid(field, 'ID vượt miền bigint');
  return parsed;
}

export class BookingInputDto {
  @Matches(dbIdPattern)
  rateId!: string;

  @IsUUID()
  @MaxLength(100)
  bookingKey!: string;

  @ValidateIf(whenPresent)
  @Matches(dbIdPattern)
  occurrenceId?: string;
}

export class ShipmentIdDto {
  @Matches(dbIdPattern)
  shipmentId!: string;
}

export class ShipmentListDto {
  @ValidateIf(whenPresent)
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  createdFrom?: string;

  @ValidateIf(whenPresent)
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  createdTo?: string;

  @ValidateIf(whenPresent)
  @Transform(decimalQuery)
  @IsInt()
  @Min(1)
  @Max(Number.MAX_SAFE_INTEGER)
  page?: number;

  @ValidateIf(whenPresent)
  @Transform(decimalQuery)
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize?: number;

  @ValidateIf(whenPresent)
  @IsIn(carrierCodes)
  carrier?: typeof carrierCodes[number];

  @ValidateIf(whenPresent)
  @IsIn(shipmentStatuses)
  shipmentStatus?: typeof shipmentStatuses[number];
}

export class BookingVerificationInputDto {
  @IsIn(['CARRIER_LOOKUP', 'MANUAL_EVIDENCE'])
  method!: 'CARRIER_LOOKUP' | 'MANUAL_EVIDENCE';

  @ValidateIf(whenPresent)
  @IsIn(['SUCCESS', 'FAILED'])
  confirmedOutcome?: 'SUCCESS' | 'FAILED';

  @ValidateIf(whenPresent)
  @IsString()
  @MaxLength(100)
  carrierTrackingCode?: string;

  @ValidateIf(whenPresent)
  @IsString()
  @MaxLength(100)
  carrierReference?: string;

  @ValidateIf(whenPresent)
  @IsString()
  evidenceNote?: string;
}

export function validateShipmentDto(expectedType: new () => object) {
  // `tsx` does not emit parameter type metadata. The explicit type also works in the built app.
  return new ValidationPipe({
    expectedType, transform: true, whitelist: true, forbidNonWhitelisted: true,
    exceptionFactory: (errors) => new ApiException(400, 'VALIDATION_ERROR', 'Dữ liệu không hợp lệ',
      errors.flatMap((entry) => Object.values(entry.constraints ?? {}).map((reason) => ({ field: entry.property, reason })))),
  });
}
