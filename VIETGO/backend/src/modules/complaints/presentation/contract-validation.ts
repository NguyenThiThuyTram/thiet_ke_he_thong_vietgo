import { ValidationPipe } from '@nestjs/common';
import type { Type } from '@nestjs/common';
import { Transform } from 'class-transformer';
import { IsInt, Max, Min, ValidateIf } from 'class-validator';
import { ApiException } from '../../../common/filters/api-exception.filter.js';

export function invalid(field: string, reason: string) {
  return new ApiException(400, 'VALIDATION_ERROR', 'Dữ liệu không hợp lệ', [{ field, reason }]);
}

// Explicit metatype also works in test runners that do not emit decorator metadata.
export class ContractPipe extends ValidationPipe {
  constructor(expectedType: Type) {
    super({
      expectedType, transform: true, whitelist: true, forbidNonWhitelisted: true,
      exceptionFactory: (errors) => new ApiException(400, 'VALIDATION_ERROR', 'Dữ liệu không hợp lệ',
        errors.flatMap((error) => Object.values(error.constraints ?? {})
          .map((reason) => ({ field: error.property, reason })))),
    });
  }
}

export const OptionalField = () => ValidateIf((_object, value) => value !== undefined);
export const TrimText = () => Transform(({ value }) => typeof value === 'string' ? value.trim() : value);

const queryInteger = () => Transform(({ value }) => typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value);

export class PageQuery {
  @OptionalField() @queryInteger() @IsInt() @Min(1) @Max(Math.floor(Number.MAX_SAFE_INTEGER / 100))
  page?: number;

  @OptionalField() @queryInteger() @IsInt() @Min(1) @Max(100)
  pageSize?: number;
}

export function dbId(value: unknown, field = 'id'): bigint {
  if (typeof value !== 'string' || !/^-?\d+$/.test(value)) throw invalid(field, 'ID phải là chuỗi số nguyên');
  const digits = value.replace(/^-?0*/, '');
  if (digits.length <= 19) {
    const id = BigInt(digits ? (value.startsWith('-') ? `-${digits}` : digits) : '0');
    if (id >= -(2n ** 63n) && id < 2n ** 63n) return id;
  }
  throw invalid(field, 'ID vượt giới hạn bigint PostgreSQL');
}
