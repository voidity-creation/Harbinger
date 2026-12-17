import { BadRequestException, Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiQuery, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { ReportsService } from './reports.service';

/** Citizen reports as the regulator sees them. Sending a report is in public/ (no login). */
@ApiTags('reports')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('regulator', 'admin')
@Controller('reports')
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  /** GET /api/reports/summary?commodity=onion&days=14 */
  @Get('summary')
  @ApiQuery({ name: 'commodity', required: true, example: 'onion' })
  @ApiQuery({ name: 'days', required: false, example: 14 })
  summary(@Query('commodity') commodity?: string, @Query('days') days?: string) {
    if (!commodity) throw new BadRequestException('commodity is required, e.g. ?commodity=onion');
    const d = days ? Number(days) : 14;
    if (!Number.isInteger(d) || d < 1 || d > 90) throw new BadRequestException('days must be a whole number from 1 to 90');
    return this.reports.summary(commodity, d);
  }
}
