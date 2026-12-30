import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '../auth/auth.guard';
import type { AuthenticatedRequest } from '../auth/authenticated-request.interface';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { IdempotencyKeyPipe } from '../stock-movements/idempotency-key.pipe';
import { CancelSaleDto, CreateSaleDto, ListSalesDto } from './dto/sale.dto';
import { saleReaders, saleWriters } from './sales.permissions';
import { SalesService } from './sales.service';

@UseGuards(AuthGuard, RolesGuard)
@Roles(...saleReaders)
@Controller('sales')
export class SalesController {
  constructor(private readonly sales: SalesService) {}

  @Post()
  @Roles(...saleWriters)
  create(
    @Req() req: AuthenticatedRequest,
    @Headers('idempotency-key') key: string | undefined,
    @Body() dto: CreateSaleDto,
  ) {
    return this.sales.create(
      req.user.companyId,
      req.user.sub,
      new IdempotencyKeyPipe().transform(key),
      dto,
    );
  }

  @Get()
  findAll(@Req() req: AuthenticatedRequest, @Query() query: ListSalesDto) {
    return this.sales.findAll(req.user.companyId, req.user.sub, query);
  }

  @Get(':id')
  findOne(
    @Req() req: AuthenticatedRequest,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
  ) {
    return this.sales.findOne(req.user.companyId, req.user.sub, id);
  }

  @Post(':id/cancel')
  @Roles(...saleWriters)
  cancel(
    @Req() req: AuthenticatedRequest,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Headers('idempotency-key') key: string | undefined,
    @Body() dto: CancelSaleDto,
  ) {
    return this.sales.cancel(
      req.user.companyId,
      req.user.sub,
      id,
      new IdempotencyKeyPipe().transform(key),
      dto,
    );
  }
}
