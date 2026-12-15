import { Body, Controller, Get, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiQuery, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { CurrentUser } from '../auth/current-user.decorator';
import { AuthUser } from '../auth/auth.types';
import { TraderService } from './trader.service';
import { CreateMovementDto } from './dto/create-movement.dto';

// Every route here needs a logged-in user with role "trader".
@ApiTags('trader')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('trader')
@Controller('trader')
export class TraderController {
  constructor(private readonly trader: TraderService) {}

  /** GET /api/trader/profile */
  @Get('profile')
  profile(@CurrentUser() user: AuthUser) {
    return this.trader.profile(user);
  }

  /** GET /api/trader/stock */
  @Get('stock')
  stock(@CurrentUser() user: AuthUser) {
    return this.trader.stock(user);
  }

  /** GET /api/trader/movements?limit=50 */
  @Get('movements')
  @ApiQuery({ name: 'limit', required: false })
  movements(@CurrentUser() user: AuthUser, @Query('limit') limit?: string) {
    return this.trader.movements(user, limit ? Number(limit) || 50 : 50);
  }

  /** POST /api/trader/movements → saves one stock in/out to the ledger */
  @Post('movements')
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateMovementDto) {
    return this.trader.createMovement(user, dto);
  }
}
