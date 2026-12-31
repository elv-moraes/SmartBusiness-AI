import { IsInt, IsUUID, Max, Min } from 'class-validator';
import { MAX_QUANTITY } from '../../products/dto/product-validation';

export class ProductLineDto {
  @IsUUID('4')
  productId: string;

  @IsInt()
  @Min(1)
  @Max(MAX_QUANTITY)
  quantity: number;
}
