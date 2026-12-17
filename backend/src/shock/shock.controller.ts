import { Body, Controller, Get, HttpCode, Param, ParseIntPipe, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiQuery, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { ShockService } from './shock.service';
import { RadarFeedService } from './radar-feed.service';
import { CheckHeadlineDto, ConfirmEventDto, SimulateShockDto } from './dto/shock.dto';

@ApiTags('shock (radar + simulator)')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('regulator', 'admin')
@Controller('shock')
export class ShockController {
  constructor(
    private readonly shock: ShockService,
    private readonly feed: RadarFeedService,
  ) {}

  /** GET /api/shock/sources?commodity=sugar → contracted imports per country */
  @Get('sources')
  @ApiQuery({ name: 'commodity', example: 'sugar' })
  sources(@Query('commodity') commodity = '') {
    return this.shock.sources(commodity);
  }

  /** POST /api/shock/simulate  { commodityId, country?, pipelineLostPct?, saveAlerts? } */
  @Post('simulate')
  @HttpCode(200)
  simulate(@Body() dto: SimulateShockDto) {
    return this.shock.simulate(dto);
  }

  /** POST /api/shock/simulate/reset → removes the alerts made by simulations (real alerts stay) */
  @Post('simulate/reset')
  @HttpCode(200)
  reset() {
    return this.shock.resetSimulation();
  }

  /** GET /api/shock/radar?limit=20&onlyEvents=true → newest headlines and what the AI made of them */
  @Get('radar')
  @ApiQuery({ name: 'limit', required: false })
  @ApiQuery({ name: 'onlyEvents', required: false })
  list(@Query('limit') limit?: string, @Query('onlyEvents') onlyEvents?: string) {
    return this.shock.listEvents(Math.trunc(Number(limit)) || 20, onlyEvents === 'true');
  }

  /** POST /api/shock/radar/check  { headline, source?, url? } */
  @Post('radar/check')
  @HttpCode(200)
  check(@Body() dto: CheckHeadlineDto) {
    return this.shock.checkHeadline(dto);
  }

  /** POST /api/shock/radar/poll → read the RSS feeds now (RADAR_FEEDS in .env) */
  @Post('radar/poll')
  @HttpCode(200)
  poll() {
    return this.feed.poll();
  }

  /** POST /api/shock/radar/:id/confirm  { eventType, commodityId?, country? } → for headlines the AI was unsure about */
  @Post('radar/:id/confirm')
  @HttpCode(200)
  confirm(@Param('id', ParseIntPipe) id: number, @Body() dto: ConfirmEventDto) {
    return this.shock.confirm(id, dto);
  }
}
