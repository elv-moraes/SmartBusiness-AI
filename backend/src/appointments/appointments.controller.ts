import {
  Body,
  Controller,
  Get,
  Header,
  Headers,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '../auth/auth.guard';
import type { AuthenticatedRequest } from '../auth/authenticated-request.interface';
import { managementRead } from '../auth/permissions';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { PaginationDto } from '../common/dto/pagination.dto';
import { IdempotencyKeyPipe } from '../stock-movements/idempotency-key.pipe';
import { AppointmentsService } from './appointments.service';
import {
  BookAppointmentDto,
  CancelAppointmentDto,
  CompleteAppointmentDto,
  ListAppointmentsDto,
  RescheduleDto,
} from './dto/appointment.dto';

@UseGuards(AuthGuard, RolesGuard)
@Roles(...managementRead.roles)
@Controller('appointments')
export class AppointmentsController {
  constructor(private readonly appointments: AppointmentsService) {}

  @Post()
  @Header('Cache-Control', 'private, no-store')
  create(
    @Req() req: AuthenticatedRequest,
    @Headers('idempotency-key') key: string | undefined,
    @Body() dto: BookAppointmentDto,
  ) {
    return this.appointments.create(
      req.user,
      new IdempotencyKeyPipe().transform(key),
      dto,
    );
  }

  @Get()
  @Header('Cache-Control', 'private, no-store')
  findAll(
    @Req() req: AuthenticatedRequest,
    @Query() query: ListAppointmentsDto,
  ) {
    return this.appointments.findAll(req.user, query);
  }

  @Get('professionals')
  @Header('Cache-Control', 'private, no-store')
  professionals(
    @Req() req: AuthenticatedRequest,
    @Query() query: PaginationDto,
  ) {
    return this.appointments.professionals(req.user, query);
  }

  @Get(':id')
  @Header('Cache-Control', 'private, no-store')
  findOne(
    @Req() req: AuthenticatedRequest,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
  ) {
    return this.appointments.findOne(req.user, id);
  }

  @Patch(':id')
  @Header('Cache-Control', 'private, no-store')
  reschedule(
    @Req() req: AuthenticatedRequest,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: RescheduleDto,
  ) {
    return this.appointments.reschedule(req.user, id, dto);
  }

  @Post(':id/complete')
  @Header('Cache-Control', 'private, no-store')
  complete(
    @Req() req: AuthenticatedRequest,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Headers('idempotency-key') key: string | undefined,
    @Body() dto: CompleteAppointmentDto,
  ) {
    return this.appointments.close(
      req.user,
      id,
      new IdempotencyKeyPipe().transform(key),
      dto,
    );
  }

  @Post(':id/cancel')
  @Header('Cache-Control', 'private, no-store')
  cancel(
    @Req() req: AuthenticatedRequest,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Headers('idempotency-key') key: string | undefined,
    @Body() dto: CancelAppointmentDto,
  ) {
    return this.appointments.close(
      req.user,
      id,
      new IdempotencyKeyPipe().transform(key),
      dto,
    );
  }
}
