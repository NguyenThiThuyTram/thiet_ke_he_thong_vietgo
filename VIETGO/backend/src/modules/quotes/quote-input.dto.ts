import { Type } from 'class-transformer';
import { IsArray, IsDefined, IsIn, IsInt, IsNumber, IsObject, IsOptional, IsString, Matches, MaxLength, Min, MinLength, ValidateIf, ValidateNested } from 'class-validator';

export class ContactDto {
  @IsString() @MinLength(1) @Matches(/\S/u, { message: 'Vui lòng nhập nội dung, không chỉ khoảng trắng' }) @MaxLength(100) name!: string;
  @IsString() @Matches(/^(?:0|\+84)[35789][0-9]{8}$/, { message: 'Nhập số di động Việt Nam 10 số hoặc +84, không có khoảng trắng' }) @MaxLength(20) phone!: string;
  @IsString() @MinLength(1) @Matches(/\S/u, { message: 'Vui lòng nhập nội dung, không chỉ khoảng trắng' }) address!: string;
  @IsString() @MinLength(1) @Matches(/\S/u, { message: 'Vui lòng nhập nội dung, không chỉ khoảng trắng' }) @MaxLength(40) provinceCode!: string;
  @IsString() @MinLength(1) @Matches(/\S/u, { message: 'Vui lòng nhập nội dung, không chỉ khoảng trắng' }) @MaxLength(40) wardCode!: string;
}
export class ParcelItemDto {
  @IsString() @MinLength(1) @Matches(/\S/u, { message: 'Vui lòng nhập nội dung, không chỉ khoảng trắng' }) @MaxLength(255) name!: string;
  @IsInt() @Min(1) quantity!: number;
  @IsOptional() @Matches(/^[0-9]+$/) price?: string | null;
  @IsOptional() @IsString() @MaxLength(100) code?: string | null;
}
export class ParcelDto {
  @IsOptional() @IsString() description?: string | null;
  @IsInt() @Min(1) weightGrams!: number;
  @IsOptional() @IsNumber() @Min(Number.MIN_VALUE) lengthCm?: number | null;
  @IsOptional() @IsNumber() @Min(Number.MIN_VALUE) widthCm?: number | null;
  @IsOptional() @IsNumber() @Min(Number.MIN_VALUE) heightCm?: number | null;
  @IsOptional() @Matches(/^[0-9]+$/) declaredValue?: string | null;
  @ValidateIf((_object, value: unknown) => value !== undefined) @IsArray() @ValidateNested({ each: true }) @Type(() => ParcelItemDto) items?: ParcelItemDto[];
}
export class QuoteInputDto {
  @IsDefined() @IsObject() @ValidateNested() @Type(() => ContactDto) sender!: ContactDto;
  @IsDefined() @IsObject() @ValidateNested() @Type(() => ContactDto) receiver!: ContactDto;
  @IsDefined() @IsObject() @ValidateNested() @Type(() => ParcelDto) parcel!: ParcelDto;
  @IsIn(['SHOP', 'RECEIVER']) payer!: 'SHOP' | 'RECEIVER';
  @Matches(/^[0-9]+$/) codAmount!: string;
  @ValidateIf((_object, value: unknown) => value !== undefined) @Matches(/^-?[0-9]+$/) occurrenceId?: string;
}
