import { BadRequestException, Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiQuery, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { PricesService } from './prices.service';

@ApiTags('prices')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('regulator', 'admin')
@Controller('prices')
export class PricesController {
  constructor(private readonly prices: PricesService) {}

  /** GET /api/prices?commodity=sugar&weeks=12 → [{ weekStart, wholesale, retail }] */
  @Get()
  @ApiQuery({ name: 'commodity', required: true, example: 'sugar' })
  @ApiQuery({ name: 'weeks', required: false, example: 12 })
  weekly(@Query('commodity') commodity?: string, @Query('weeks') weeks?: string) {
    if (!commodity) throw new BadRequestException('commodity is required, e.g. ?commodity=sugar');
    const w = weeks ? Number(weeks) : 12;
    if (!Number.isInteger(w) || w < 1 || w > 52) throw new BadRequestException('weeks must be a whole number from 1 to 52');
    return this.prices.weekly(commodity, w);
  }
}
