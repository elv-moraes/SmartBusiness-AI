import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsEnum,
  IsInt,
  IsISO8601,
  IsObject,
  IsString,
  IsUUID,
  Matches,
  Max,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { PaginationDto } from '../../common/dto/pagination.dto';
import { ProductLineDto } from '../../common/dto/product-line.dto';
import { AppointmentStatus } from '../../generated/prisma/enums';
import { trimString } from '../../products/dto/product-validation';

// Milliseconds are stored exactly. Always resolve the instant without the host timezone.
const instant =
  /^[1-9]\d{3}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,3})?)?(?:Z|[+-](?:(?:0\d|1[0-3]):[0-5]\d|14:00))$/;

export class BookAppointmentDto {
  @IsUUID('4') customerId: string;
  @IsUUID('4') professionalId: string;
  @IsUUID('4') serviceId: string;
  @IsISO8601({ strict: true }) @Matches(instant) startsAt: string;
}

class AppointmentVersion {
  @IsInt() @Min(1) @Max(2147483646) version: number;
}

export class RescheduleDto extends AppointmentVersion {
  @IsISO8601({ strict: true }) @Matches(instant) startsAt: string;
}

export class CompleteAppointmentDto extends AppointmentVersion {
  @IsArray()
  @ArrayMaxSize(100)
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => ProductLineDto)
  materials: ProductLineDto[];
}

export class CancelAppointmentDto extends AppointmentVersion {
  @Transform(trimString)
  @IsString()
  @Matches(/^[^\p{Cc}\p{Cs}]{2,500}$/u)
  reason: string;
}

export class ListAppointmentsDto extends PaginationDto {
  @ValidateIf((_o, v: unknown) => v !== undefined)
  @IsUUID('4')
  customerId?: string;
  @ValidateIf((_o, v: unknown) => v !== undefined)
  @IsUUID('4')
  professionalId?: string;
  @ValidateIf((_o, v: unknown) => v !== undefined)
  @IsUUID('4')
  serviceId?: string;
  @ValidateIf((_o, v: unknown) => v !== undefined)
  @IsEnum(AppointmentStatus)
  status?: AppointmentStatus;
  @ValidateIf((_o, v: unknown) => v !== undefined)
  @IsISO8601({ strict: true })
  @Matches(instant)
  startDate?: string;
  @ValidateIf((_o, v: unknown) => v !== undefined)
  @IsISO8601({ strict: true })
  @Matches(instant)
  endDate?: string;
}
