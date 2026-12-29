import { IsIn, IsUUID, ValidateIf } from 'class-validator';
import { PaginationDto } from '../../common/dto/pagination.dto';

const statuses = ['LOW_STOCK', 'OUT_OF_STOCK'] as const;
export type StockAlertStatus = (typeof statuses)[number];

export class ListStockAlertsDto extends PaginationDto {
  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsUUID('4')
  categoryId?: string;

  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsIn(statuses)
  status?: StockAlertStatus;
}
