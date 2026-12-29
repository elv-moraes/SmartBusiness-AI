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
import { UserRole } from '../generated/prisma/enums';
import { IdempotencyKeyPipe } from '../stock-movements/idempotency-key.pipe';
import { CancelSaleDto, CreateSaleDto, ListSalesDto } from './dto/sale.dto';
import { SalesService } from './sales.service';

@UseGuards(AuthGuard, RolesGuard)
@Roles(UserRole.OWNER, UserRole.MANAGER, UserRole.EMPLOYEE)
@Controller('sales')
export class SalesController {
  constructor(private readonly sales: SalesService) {}

  @Post()
  @Roles(UserRole.OWNER, UserRole.MANAGER)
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
    return this.sales.findAll(req.user.companyId, query);
  }

  @Get(':id')
  findOne(
    @Req() req: AuthenticatedRequest,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
  ) {
    return this.sales.findOne(req.user.companyId, id);
  }

  @Post(':id/cancel')
  @Roles(UserRole.OWNER, UserRole.MANAGER)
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
