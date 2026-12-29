import { Transform } from 'class-transformer';
import { IsInt, Max, Min } from 'class-validator';

function integerQuery({ value }: { value: unknown }): unknown {
  return typeof value === 'string' && /^\d+$/.test(value)
    ? Number(value)
    : value;
}

export class PaginationDto {
  @Transform(integerQuery)
  @IsInt()
  @Min(1)
  @Max(21474836)
  page = 1;

  @Transform(integerQuery)
  @IsInt()
  @Min(1)
  @Max(100)
  limit = 20;
}
