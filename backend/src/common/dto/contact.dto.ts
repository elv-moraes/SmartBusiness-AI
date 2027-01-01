import { BadRequestException } from '@nestjs/common';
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
import { PaginationDto } from './pagination.dto';
import { trimString } from '../../products/dto/product-validation';

// PostgreSQL counts code points, including emoji variation selectors.
// In Unicode mode a valid surrogate pair is one point. Cs rejects unpaired halves.
export function NameText() {
  return Matches(/^[^\p{Cc}\p{Cs}]{1,120}$/u, {
    message:
      '$property deve ter até 120 caracteres válidos, sem caracteres de controle.',
  });
}

function normalizeEmail({ value }: { value: unknown }): unknown {
  if (typeof value !== 'string') return value;
  // IsEmail checks the byte length via encodeURI, which throws on malformed UTF-16.
  if (/\p{Cs}/u.test(value)) {
    throw new BadRequestException(['E-mail inválido.']);
  }
  return value.trim().toLowerCase();
}

class ContactDto {
  @IsOptional()
  @Transform(normalizeEmail)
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
  @Matches(/^[^\0\p{Cs}]{1,1000}$/u, {
    message: 'As anotações devem ter de 1 a 1.000 caracteres válidos.',
  })
  notes?: string | null;
}

export class CreateContactDto extends ContactDto {
  @Transform(trimString)
  @IsString()
  @MinLength(2)
  @NameText()
  name: string;
}

export class UpdateContactDto extends ContactDto {
  @IsInt()
  @Min(1)
  @Max(2147483646)
  version: number;

  @ValidateIf((_object, value: unknown) => value !== undefined)
  @Transform(trimString)
  @IsString()
  @MinLength(2)
  @NameText()
  name?: string;

  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsBoolean()
  isActive?: boolean;
}

export function booleanQuery({ value }: { value: unknown }) {
  return value === 'true' ? true : value === 'false' ? false : value;
}

export class ListByNameDto extends PaginationDto {
  @ValidateIf((_object, value: unknown) => value !== undefined)
  @Transform(trimString)
  @IsString()
  @MinLength(1)
  @NameText()
  search?: string;

  @ValidateIf((_object, value: unknown) => value !== undefined)
  @Transform(booleanQuery)
  @IsBoolean()
  isActive?: boolean;
}
