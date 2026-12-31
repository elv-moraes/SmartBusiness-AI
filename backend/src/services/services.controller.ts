import {
  Body,
  Controller,
  Get,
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
import { manageAccess, readAccess } from '../auth/permissions';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { ServicesService } from './services.service';
import {
  CreateServiceDto,
  UpdateServiceDto,
  ListServicesDto,
} from './dto/service.dto';

@UseGuards(AuthGuard, RolesGuard)
@Roles(...readAccess.roles)
@Controller('services')
export class ServicesController {
  constructor(private readonly services: ServicesService) {}

  @Post()
  @Roles(...manageAccess.roles)
  create(@Req() req: AuthenticatedRequest, @Body() dto: CreateServiceDto) {
    return this.services.create(req.user, dto);
  }

  @Get()
  findAll(@Req() req: AuthenticatedRequest, @Query() query: ListServicesDto) {
    return this.services.findAll(req.user, query);
  }

  @Get(':id')
  findOne(
    @Req() req: AuthenticatedRequest,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
  ) {
    return this.services.findOne(req.user, id);
  }

  @Patch(':id')
  @Roles(...manageAccess.roles)
  update(
    @Req() req: AuthenticatedRequest,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: UpdateServiceDto,
  ) {
    return this.services.update(req.user, id, dto);
  }
}
