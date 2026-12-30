import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { PrismaModule } from '../prisma/prisma.module';
import { StockMovementsModule } from '../stock-movements/stock-movements.module';
import { SalesController } from './sales.controller';
import { SalesService } from './sales.service';

@Module({
  imports: [AuthModule, PrismaModule, StockMovementsModule],
  controllers: [SalesController],
  providers: [SalesService],
})
export class SalesModule {}
