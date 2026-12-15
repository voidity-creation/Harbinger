import { BadRequestException, Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiQuery, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { ForecastsService } from './forecasts.service';

@ApiTags('forecasts')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('regulator', 'admin')
@Controller('forecasts')
export class ForecastsController {
  constructor(private readonly forecasts: ForecastsService) {}

  /** GET /api/forecasts/latest?commodity=onion&scenario=normal */
  @Get('latest')
  @ApiQuery({ name: 'commodity', required: true, example: 'onion' })
  @ApiQuery({ name: 'scenario', required: false, enum: ['normal', 'shock'] })
  latest(@Query('commodity') commodity?: string, @Query('scenario') scenario?: string) {
    if (!commodity) throw new BadRequestException('commodity is required, e.g. ?commodity=onion');
    const s = scenario ?? 'normal';
    if (s !== 'normal' && s !== 'shock') throw new BadRequestException('scenario must be normal or shock');
    return this.forecasts.latest(commodity, s);
  }
}
