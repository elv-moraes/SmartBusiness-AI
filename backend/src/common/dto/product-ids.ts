import { applyDecorators } from '@nestjs/common';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsUUID,
  ValidateIf,
} from 'class-validator';

const maxProductIds = 100;

function isProductBatch(value: unknown): value is unknown[] {
  return Array.isArray(value) && value.length <= maxProductIds;
}

export function ProductIds(minimum: number) {
  // ArrayMaxSize alone does not stop the other validators. Keep per-item
  // validation and ArrayUnique's pairwise comparisons within the batch limit.
  const validateIf = (_dto: unknown, value: unknown) => isProductBatch(value);
  return applyDecorators(
    ValidateIf((_dto, value: unknown) => value !== undefined),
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
