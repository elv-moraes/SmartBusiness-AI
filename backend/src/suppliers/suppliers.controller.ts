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
import { SuppliersService } from './suppliers.service';
import {
  CreateSupplierDto,
  ListSuppliersDto,
  ListSupplierProductsDto,
  UpdateSupplierDto,
} from './dto/supplier.dto';

@UseGuards(AuthGuard, RolesGuard)
@Roles(...managementRead.roles)
@Controller('suppliers')
export class SuppliersController {
  constructor(private readonly suppliers: SuppliersService) {}

  @Post()
  @Roles(...manageAccess.roles)
  @Header('Cache-Control', 'private, no-store')
  create(@Req() req: AuthenticatedRequest, @Body() dto: CreateSupplierDto) {
    return this.suppliers.create(req.user, dto);
  }

  @Get()
  @Header('Cache-Control', 'private, no-store')
  findAll(@Req() req: AuthenticatedRequest, @Query() query: ListSuppliersDto) {
    return this.suppliers.findAll(req.user, query);
  }

  @Get(':id')
  @Header('Cache-Control', 'private, no-store')
  findOne(
    @Req() req: AuthenticatedRequest,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
  ) {
    return this.suppliers.findOne(req.user, id);
  }

  @Get(':id/products')
  @Header('Cache-Control', 'private, no-store')
  products(
    @Req() req: AuthenticatedRequest,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Query() query: ListSupplierProductsDto,
  ) {
    return this.suppliers.products(req.user, id, query);
  }

  @Patch(':id')
  @Roles(...manageAccess.roles)
  @Header('Cache-Control', 'private, no-store')
  update(
    @Req() req: AuthenticatedRequest,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: UpdateSupplierDto,
  ) {
    return this.suppliers.update(req.user, id, dto);
  }
}
