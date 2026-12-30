import { Controller, Get } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { ZodResponse, createZodDto } from "nestjs-zod";
import { CurrentUser } from "@/common/auth";
import { type HomeScreenResponse, homeScreenResponseSchema } from "@/shared/schemas";
import { HomeScreenService } from "./home-screen.service";

class HomeScreenDto extends createZodDto(homeScreenResponseSchema) {}

@ApiTags("screens")
@Controller("screens/home")
export class HomeScreenController {
  constructor(private readonly homeScreen: HomeScreenService) {}

  @Get()
  @ApiOperation({ summary: "Início: tudo o que a tela mostra, já calculado e formatado" })
  @ZodResponse({ type: HomeScreenDto })
  get(@CurrentUser() userId: string): Promise<HomeScreenResponse> {
    return this.homeScreen.get(userId);
  }
}
