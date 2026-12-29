import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { PrismaModule } from '../prisma/prisma.module';
import { StockAlertsController } from './stock-alerts.controller';
import { StockAlertsService } from './stock-alerts.service';

@Module({
  imports: [PrismaModule, AuthModule],
  controllers: [StockAlertsController],
  providers: [StockAlertsService],
})
export class StockAlertsModule {}
