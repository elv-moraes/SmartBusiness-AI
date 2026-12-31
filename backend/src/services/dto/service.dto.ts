import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsInt,
  IsString,
  Matches,
  Max,
  Min,
  ValidateIf,
} from 'class-validator';
import { PaginationDto } from '../../common/dto/pagination.dto';
import {
  MONEY_PATTERN,
  trimString,
} from '../../products/dto/product-validation';

function optionalField(_object: unknown, value: unknown) {
  return value !== undefined;
}

export class CreateServiceDto {
  @Transform(trimString)
  @IsString()
  @Matches(/^[^\p{Cc}\p{Cs}]{2,120}$/u)
  name: string;

  @IsString()
  @Matches(MONEY_PATTERN)
  price: string;

  @IsInt()
  @Min(1)
  @Max(1440)
  durationMinutes: number;
}

export class UpdateServiceDto {
  @IsInt()
  @Min(1)
  @Max(2147483646)
  version: number;

  @ValidateIf(optionalField)
  @Transform(trimString)
  @IsString()
  @Matches(/^[^\p{Cc}\p{Cs}]{2,120}$/u)
  name?: string;

  @ValidateIf(optionalField)
  @IsString()
  @Matches(MONEY_PATTERN)
  price?: string;

  @ValidateIf(optionalField)
  @IsInt()
  @Min(1)
  @Max(1440)
  durationMinutes?: number;

  @ValidateIf(optionalField)
  @IsBoolean()
  isActive?: boolean;
}

export class ListServicesDto extends PaginationDto {
  @ValidateIf(optionalField)
  @Transform(trimString)
  @IsString()
  @Matches(/^[^\p{Cc}\p{Cs}]{0,120}$/u)
  search?: string;

  @ValidateIf(optionalField)
  @Transform(({ value }: { value: unknown }) =>
    value === 'true' ? true : value === 'false' ? false : value,
  )
  @IsBoolean()
  isActive?: boolean;
}
