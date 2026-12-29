import { Controller, Get, Header, Query, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../auth/auth.guard';
import type { AuthenticatedRequest } from '../auth/authenticated-request.interface';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { UserRole } from '../generated/prisma/enums';
import { ListStockAlertsDto } from './dto/list-stock-alerts.dto';
import { StockAlertsService } from './stock-alerts.service';

@UseGuards(AuthGuard, RolesGuard)
@Roles(UserRole.OWNER, UserRole.MANAGER, UserRole.EMPLOYEE)
@Controller('stock-alerts')
export class StockAlertsController {
  constructor(private readonly service: StockAlertsService) {}

  @Get()
  @Header('Cache-Control', 'private, no-store')
  findAll(
    @Req() request: AuthenticatedRequest,
    @Query() query: ListStockAlertsDto,
  ) {
    return this.service.findAll(request.user.companyId, query);
  }
}
