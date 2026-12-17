import { BadRequestException, Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiQuery, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { DashboardService } from './dashboard.service';

@ApiTags('dashboard')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('regulator', 'admin')
@Controller('dashboard')
export class DashboardController {
  constructor(private readonly dashboard: DashboardService) {}

  /** GET /api/dashboard/overview (regulator) */
  @Get('overview')
  overview() {
    return this.dashboard.overview();
  }

  /** GET /api/dashboard/divisions?commodity=sugar (regulator) */
  @Get('divisions')
  @ApiQuery({ name: 'commodity', required: true, example: 'sugar' })
  divisions(@Query('commodity') commodity?: string) {
    if (!commodity || typeof commodity !== 'string') throw new BadRequestException('commodity is required, e.g. ?commodity=sugar');
    return this.dashboard.divisions(commodity);
  }
}
