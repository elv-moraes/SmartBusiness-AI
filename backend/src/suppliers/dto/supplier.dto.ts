import { applyDecorators } from '@nestjs/common';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsOptional,
  IsString,
  IsUUID,
  ValidateIf,
} from 'class-validator';
import {
  booleanQuery,
  CreateContactDto,
  ListByNameDto,
  NameText,
  UpdateContactDto,
} from '../../common/dto/contact.dto';
import { trimString } from '../../products/dto/product-validation';

function provided(_dto: unknown, value: unknown) {
  return value !== undefined;
}

function ContactPerson() {
  return applyDecorators(
    IsOptional(),
    Transform(trimString),
    IsString(),
    NameText(),
  );
}

const maxProductIds = 100;

function isProductBatch(value: unknown): value is unknown[] {
  return Array.isArray(value) && value.length <= maxProductIds;
}

function ProductIds(minimum: number) {
  // ArrayMaxSize alone does not stop the other validators. Keep per-item
  // validation and ArrayUnique's pairwise comparisons within the batch limit.
  const validateIf = (_dto: unknown, value: unknown) => isProductBatch(value);
  return applyDecorators(
    ValidateIf(provided),
    IsArray(),
    ArrayMinSize(minimum),
    ArrayMaxSize(maxProductIds),
    ArrayUnique({ validateIf }),
    IsUUID('4', { each: true, validateIf }),
    // Compare UUIDs as stored by PostgreSQL, including for uniqueness checks.
    Transform(({ value }: { value: unknown }) =>
      isProductBatch(value)
        ? value.map((id: unknown) =>
            typeof id === 'string' ? id.toLowerCase() : id,
          )
        : value,
    ),
  );
}

export class CreateSupplierDto extends CreateContactDto {
  @ContactPerson()
  contactName?: string | null;

  @ProductIds(0)
  productIds?: string[];
}

export class UpdateSupplierDto extends UpdateContactDto {
  @ContactPerson()
  contactName?: string | null;

  @ProductIds(1)
  addProductIds?: string[];

  @ProductIds(1)
  removeProductIds?: string[];
}

export class ListSuppliersDto extends ListByNameDto {
  @ValidateIf(provided)
  @IsUUID('4')
  productId?: string;
}

export class ListSupplierProductsDto extends ListByNameDto {
  @ValidateIf(provided)
  @Transform(booleanQuery)
  @IsBoolean()
  lowStockOnly?: boolean;
}
