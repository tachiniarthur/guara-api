import { Controller, Get } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { ZodResponse, createZodDto } from "nestjs-zod";
import { CurrentUser } from "@/common/auth";
import { type CategoryListResponse, categoryListResponseSchema } from "@/shared/schemas";
import { CategoriesService } from "./categories.service";

class CategoryListDto extends createZodDto(categoryListResponseSchema) {}

@ApiTags("categories")
@Controller("categories")
export class CategoriesController {
  constructor(private readonly categories: CategoriesService) {}

  @Get()
  @ApiOperation({ summary: "Categorias de gasto e de receita, com as subcategorias" })
  @ZodResponse({ type: CategoryListDto })
  list(@CurrentUser() userId: string): Promise<CategoryListResponse> {
    return this.categories.list(userId);
  }
}
