import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Header,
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
import { manageAccess, readAccess } from '../auth/permissions';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { hasJsonObject } from '../common/json-body';
import { IdempotencyKeyPipe } from '../stock-movements/idempotency-key.pipe';
import {
  BillAppointmentDto,
  CancelSaleDto,
  CreateSaleDto,
  ListSalesDto,
} from './dto/sale.dto';
import { SalesService } from './sales.service';

@UseGuards(AuthGuard, RolesGuard)
@Roles(...readAccess.roles)
@Controller('sales')
export class SalesController {
  constructor(private readonly sales: SalesService) {}

  @Post()
  @Header('Cache-Control', 'private, no-store')
  @Roles(...manageAccess.roles)
  create(
    @Req() req: AuthenticatedRequest,
    @Headers('idempotency-key') key: string | undefined,
    @Body() dto: CreateSaleDto,
  ) {
    return this.sales.create(
      req.user,
      new IdempotencyKeyPipe().transform(key),
      dto,
    );
  }

  @Post('appointments/:appointmentId')
  @Header('Cache-Control', 'private, no-store')
  @Roles(...manageAccess.roles)
  billAppointment(
    @Req() req: AuthenticatedRequest,
    @Param('appointmentId', new ParseUUIDPipe({ version: '4' }))
    appointmentId: string,
    @Headers('idempotency-key') key: string | undefined,
    @Body() dto: BillAppointmentDto,
  ) {
    // All fields are optional. An empty or unparsed body can become an
    // empty DTO, which is also a valid command to charge the full service.
    if (!hasJsonObject(req)) {
      throw new BadRequestException(
        'Envie um objeto JSON. Para cobrar apenas o serviço, envie {}.',
      );
    }
    return this.sales.billAppointment(
      req.user,
      appointmentId,
      new IdempotencyKeyPipe().transform(key),
      dto,
    );
  }

  @Get()
  @Header('Cache-Control', 'private, no-store')
  findAll(@Req() req: AuthenticatedRequest, @Query() query: ListSalesDto) {
    return this.sales.findAll(req.user, query);
  }

  @Get(':id')
  @Header('Cache-Control', 'private, no-store')
  findOne(
    @Req() req: AuthenticatedRequest,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
  ) {
    return this.sales.findOne(req.user, id);
  }

  @Post(':id/cancel')
  @Header('Cache-Control', 'private, no-store')
  @Roles(...manageAccess.roles)
  cancel(
    @Req() req: AuthenticatedRequest,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Headers('idempotency-key') key: string | undefined,
    @Body() dto: CancelSaleDto,
  ) {
    return this.sales.cancel(
      req.user,
      id,
      new IdempotencyKeyPipe().transform(key),
      dto,
    );
  }
}
