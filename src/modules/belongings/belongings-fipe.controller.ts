import { Controller, Get, Query } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { ZodResponse, createZodDto } from "nestjs-zod";
import {
  type FipeOptionListResponse,
  type FipePriceResponse,
  fipeBrandsQuerySchema,
  fipeModelsQuerySchema,
  fipeOptionListResponseSchema,
  fipePriceQuerySchema,
  fipePriceResponseSchema,
  fipeYearsQuerySchema,
} from "@/shared/schemas";
import { FipeService } from "./fipe.service";

class FipeBrandsQueryDto extends createZodDto(fipeBrandsQuerySchema) {}
class FipeModelsQueryDto extends createZodDto(fipeModelsQuerySchema) {}
class FipeYearsQueryDto extends createZodDto(fipeYearsQuerySchema) {}
class FipePriceQueryDto extends createZodDto(fipePriceQuerySchema) {}
class FipeOptionListDto extends createZodDto(fipeOptionListResponseSchema) {}
class FipePriceDto extends createZodDto(fipePriceResponseSchema) {}

/**
 * Busca do veículo na tabela FIPE (tipo → marca → modelo → ano → preço), para o cadastro. Com
 * cache longo; a FIPE fora do ar serve a última cópia (`stale`) ou responde 503.
 */
@ApiTags("belongings")
@Controller("belongings/fipe")
export class BelongingsFipeController {
  constructor(private readonly fipe: FipeService) {}

  @Get("brands")
  @ApiOperation({ summary: "Marcas da tabela FIPE por tipo de veículo" })
  @ZodResponse({ type: FipeOptionListDto })
  brands(@Query() query: FipeBrandsQueryDto): Promise<FipeOptionListResponse> {
    return this.fipe.brands(query.type);
  }

  @Get("models")
  @ApiOperation({ summary: "Modelos de uma marca" })
  @ZodResponse({ type: FipeOptionListDto })
  models(@Query() query: FipeModelsQueryDto): Promise<FipeOptionListResponse> {
    return this.fipe.models(query.type, query.brand);
  }

  @Get("years")
  @ApiOperation({ summary: "Anos-modelo de um modelo (código do ano: ano e combustível)" })
  @ZodResponse({ type: FipeOptionListDto })
  years(@Query() query: FipeYearsQueryDto): Promise<FipeOptionListResponse> {
    return this.fipe.years(query);
  }

  @Get("price")
  @ApiOperation({
    summary: "Preço do veículo na tabela FIPE",
    description: "Traz o código FIPE e o código do ano, que o cadastro do veículo usa.",
  })
  @ZodResponse({ type: FipePriceDto })
  price(@Query() query: FipePriceQueryDto): Promise<FipePriceResponse> {
    return this.fipe.price(query);
  }
}
