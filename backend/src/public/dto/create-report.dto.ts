import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsNumber, IsString, Matches, Max, Min } from 'class-validator';

/** Body of POST /api/public/reports. No name, phone or address: reports are anonymous. */
export class CreateReportDto {
  @ApiProperty({ example: 1, description: 'From GET /public/divisions' })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(32767)
  divisionId!: number;

  @ApiProperty({ example: 'onion' })
  @IsString()
  @Matches(/^[a-z0-9_-]{1,20}$/, { message: 'commodityId is not valid' })
  commodityId!: string;

  @ApiProperty({ example: 95, description: 'Taka per kg (or per litre for oil)' })
  @IsNumber({ allowNaN: false, allowInfinity: false, maxDecimalPlaces: 2 })
  @Min(0.01)
  @Max(999999)
  pricePaid!: number;
}
