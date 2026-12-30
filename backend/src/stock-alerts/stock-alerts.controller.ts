import { Controller, Get, Header, Query, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../auth/auth.guard';
import type { AuthenticatedRequest } from '../auth/authenticated-request.interface';
import { readAccess } from '../auth/permissions';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { ListStockAlertsDto } from './dto/list-stock-alerts.dto';
import { StockAlertsService } from './stock-alerts.service';

@UseGuards(AuthGuard, RolesGuard)
@Roles(...readAccess.roles)
@Controller('stock-alerts')
export class StockAlertsController {
  constructor(private readonly service: StockAlertsService) {}

  @Get()
  @Header('Cache-Control', 'private, no-store')
  findAll(
    @Req() request: AuthenticatedRequest,
    @Query() query: ListStockAlertsDto,
  ) {
    return this.service.findAll(request.user, query);
  }
}
