import { BadRequestException, Body, Controller, Get, Post, Query, UseGuards } from '@nestjs/common';
import { ApiQuery, ApiTags } from '@nestjs/swagger';
import { CreateReportDto } from './dto/create-report.dto';
import { PublicService } from './public.service';
import { ReportLimitGuard } from './report-limit.guard';

/** The only endpoints that work without a login. They never return holders, stock per business or alerts. */
@ApiTags('public')
@Controller('public')
export class PublicController {
  constructor(private readonly service: PublicService) {}

  /** GET /api/public/barometer → supply and prices per commodity */
  @Get('barometer')
  barometer() {
    return this.service.barometer();
  }

  /** GET /api/public/divisions → for the "Your division" menu */
  @Get('divisions')
  divisions() {
    return this.service.divisions();
  }

  /** GET /api/public/rumour?commodity=sugar */
  @Get('rumour')
  @ApiQuery({ name: 'commodity', required: true, example: 'sugar' })
  rumour(@Query('commodity') commodity?: string) {
    if (!commodity || typeof commodity !== 'string') throw new BadRequestException('commodity is required, e.g. ?commodity=sugar');
    return this.service.rumour(commodity);
  }

  /** POST /api/public/reports  body { divisionId, commodityId, pricePaid } */
  @Post('reports')
  @UseGuards(ReportLimitGuard)
  report(@Body() dto: CreateReportDto) {
    return this.service.report(dto);
  }
}
