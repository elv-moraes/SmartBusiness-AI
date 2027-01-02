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
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { PaginationDto } from '../../common/dto/pagination.dto';
import { ProductIds } from '../../common/dto/product-ids';
import { ProductLineDto } from '../../common/dto/product-line.dto';
import { trimString } from '../../products/dto/product-validation';

class DiscountDto {
  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsString()
  @Matches(/^(0|[1-9]\d{0,21})(\.\d{1,2})?$/)
  discount?: string;
}

export class BillAppointmentDto extends DiscountDto {
  // Omission means the service price already covers all materials.
  @ProductIds(0)
  materialProductIds?: string[];
}

export class CreateSaleDto extends DiscountDto {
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
}

export class CancelSaleDto {
  @Transform(trimString)
  @IsString()
  // PostgreSQL counts Unicode code points, including variation selectors.
  // A lone surrogate would be replaced on write and fail an identical retry.
  @Matches(/^[^\0\p{Cs}]{2,500}$/u, {
    message: 'O motivo deve ter de 2 a 500 caracteres Unicode válidos.',
  })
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
  appointmentId?: string;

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
