import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsISO8601,
  IsObject,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { PaginationDto } from '../../common/dto/pagination.dto';
import { ProductLineDto } from '../../common/dto/product-line.dto';
import { trimString } from '../../products/dto/product-validation';

export class CreateSaleDto {
  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsUUID('4')
  customerId?: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => ProductLineDto)
  items: ProductLineDto[];

  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsString()
  @Matches(/^(0|[1-9]\d{0,21})(\.\d{1,2})?$/)
  discount?: string;
}

export class CancelSaleDto {
  @Transform(trimString)
  @IsString()
  @MinLength(2)
  @MaxLength(500)
  @Matches(/^[^\0]*$/)
  reason: string;

  // An empty list explicitly means that no goods came back.
  @IsArray()
  @ArrayMaxSize(100)
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => ProductLineDto)
  returnedItems: ProductLineDto[];
}

export class ListSalesDto extends PaginationDto {
  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsUUID('4')
  customerId?: string;

  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsIn(['COMPLETED', 'CANCELLED'])
  status?: 'COMPLETED' | 'CANCELLED';

  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsUUID('4')
  productId?: string;

  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsISO8601({ strict: true })
  @Matches(/T.*(?:Z|[+-]\d{2}:\d{2})$/)
  startDate?: string;

  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsISO8601({ strict: true })
  @Matches(/T.*(?:Z|[+-]\d{2}:\d{2})$/)
  endDate?: string;
}
