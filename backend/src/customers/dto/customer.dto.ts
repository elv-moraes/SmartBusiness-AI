import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEmail,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
} from 'class-validator';
import { PaginationDto } from '../../common/dto/pagination.dto';
import { trimString } from '../../products/dto/product-validation';

class ContactDto {
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsEmail()
  @Matches(/^[^\s\p{Cc}]+$/u)
  @MaxLength(254)
  email?: string | null;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(30)
  @Matches(/^\+?(?:[(). -]*[0-9]){7,15}[(). -]*$/)
  phone?: string | null;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MinLength(1)
  @MaxLength(1000)
  @Matches(/^[^\0]*$/)
  notes?: string | null;
}

export class CreateCustomerDto extends ContactDto {
  @Transform(trimString)
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  @Matches(/^\P{Cc}+$/u)
  name: string;
}

export class UpdateCustomerDto extends ContactDto {
  @IsInt()
  @Min(1)
  @Max(2147483646)
  version: number;

  @ValidateIf((_object, value: unknown) => value !== undefined)
  @Transform(trimString)
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  @Matches(/^\P{Cc}+$/u)
  name?: string;

  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsBoolean()
  isActive?: boolean;
}

export class ListCustomersDto extends PaginationDto {
  @ValidateIf((_object, value: unknown) => value !== undefined)
  @Transform(trimString)
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  @Matches(/^\P{Cc}+$/u)
  search?: string;

  @ValidateIf((_object, value: unknown) => value !== undefined)
  @Transform(({ value }: { value: unknown }) =>
    value === 'true' ? true : value === 'false' ? false : value,
  )
  @IsBoolean()
  isActive?: boolean;
}
