import {
  Body,
  Controller,
  Get,
  Header,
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
import { manageAccess, managementRead } from '../auth/permissions';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { CustomersService } from './customers.service';
import {
  CreateCustomerDto,
  ListCustomersDto,
  UpdateCustomerDto,
} from './dto/customer.dto';

@UseGuards(AuthGuard, RolesGuard)
@Roles(...managementRead.roles)
@Controller('customers')
export class CustomersController {
  constructor(private readonly customers: CustomersService) {}

  @Post()
  @Roles(...manageAccess.roles)
  @Header('Cache-Control', 'private, no-store')
  create(@Req() req: AuthenticatedRequest, @Body() dto: CreateCustomerDto) {
    return this.customers.create(req.user, dto);
  }

  @Get()
  @Header('Cache-Control', 'private, no-store')
  findAll(@Req() req: AuthenticatedRequest, @Query() query: ListCustomersDto) {
    return this.customers.findAll(req.user, query);
  }

  @Get(':id')
  @Header('Cache-Control', 'private, no-store')
  findOne(
    @Req() req: AuthenticatedRequest,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
  ) {
    return this.customers.findOne(req.user, id);
  }

  @Patch(':id')
  @Roles(...manageAccess.roles)
  @Header('Cache-Control', 'private, no-store')
  update(
    @Req() req: AuthenticatedRequest,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: UpdateCustomerDto,
  ) {
    return this.customers.update(req.user, id, dto);
  }
}
