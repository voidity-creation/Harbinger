import { BadRequestException, Body, Controller, Get, HttpCode, Param, ParseIntPipe, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiQuery, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { CurrentUser } from '../auth/current-user.decorator';
import { AuthUser } from '../auth/auth.types';
import { AlertsService } from './alerts.service';
import { AlertActionDto } from './dto/alert-action.dto';

const STATUSES = ['open', 'actioned', 'dismissed'];
const TYPES = ['hoarding', 'release', 'import', 'shortage'];

@ApiTags('alerts')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('regulator', 'admin')
@Controller('alerts')
export class AlertsController {
  constructor(private readonly alerts: AlertsService) {}

  /** GET /api/alerts?status=open&type=hoarding&commodity=onion&limit=50 */
  @Get()
  @ApiQuery({ name: 'status', required: false, enum: STATUSES })
  @ApiQuery({ name: 'type', required: false, enum: TYPES })
  @ApiQuery({ name: 'commodity', required: false })
  @ApiQuery({ name: 'limit', required: false })
  list(
    @Query('status') status?: string,
    @Query('type') type?: string,
    @Query('commodity') commodity?: string,
    @Query('limit') limit?: string,
  ) {
    if (status && !STATUSES.includes(status)) throw new BadRequestException(`status must be one of: ${STATUSES.join(', ')}`);
    if (type && !TYPES.includes(type)) throw new BadRequestException(`type must be one of: ${TYPES.join(', ')}`);
    return this.alerts.list({ status, type, commodity, limit: limit ? Number(limit) || 50 : 50 });
  }

  /** GET /api/alerts/:id */
  @Get(':id')
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.alerts.findOne(id);
  }

  /** POST /api/alerts/:id/action  body { "action": "send_dncrp" | "approve_release" | "notify_ministry" | "dismiss" } */
  @Post(':id/action')
  @HttpCode(200)
  act(@Param('id', ParseIntPipe) id: number, @Body() dto: AlertActionDto, @CurrentUser() user: AuthUser) {
    return this.alerts.act(id, dto.action, user);
  }
}
