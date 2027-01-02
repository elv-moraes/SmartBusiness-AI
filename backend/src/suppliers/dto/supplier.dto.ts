import { applyDecorators } from '@nestjs/common';
import { Transform } from 'class-transformer';
import {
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
import { ProductIds } from '../../common/dto/product-ids';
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
