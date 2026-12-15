import { Controller, Get } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { CommoditiesService } from './commodities.service';

@ApiTags('commodities')
@Controller('commodities')
export class CommoditiesController {
  constructor(private readonly commodities: CommoditiesService) {}

  /** GET /api/commodities (public) */
  @Get()
  findAll() {
    return this.commodities.findAll();
  }
}
