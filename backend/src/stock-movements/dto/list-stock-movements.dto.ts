import {
  IsEnum,
  IsISO8601,
  IsUUID,
  Matches,
  ValidateIf,
} from 'class-validator';
import { PaginationDto } from '../../common/dto/pagination.dto';
import { StockMovementType } from '../../generated/prisma/enums';

export class ListStockMovementsDto extends PaginationDto {
  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsUUID('4')
  productId?: string;

  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsEnum(StockMovementType)
  type?: StockMovementType;

  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsISO8601({ strict: true })
  @Matches(/T.*(?:Z|[+-]\d{2}:\d{2})$/)
  startDate?: string;

  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsISO8601({ strict: true })
  @Matches(/T.*(?:Z|[+-]\d{2}:\d{2})$/)
  endDate?: string;
}
