import { Module } from "@nestjs/common";
import { HomeScreenModule } from "./home/home-screen.module";

/**
 * Rotas por tela (`/v1/screens/...`): cada uma entrega numa chamada os campos que a tela mostra,
 * já calculados e formatados. Só compõem os services exportados dos módulos de domínio; nenhum
 * módulo de domínio depende delas.
 */
@Module({ imports: [HomeScreenModule] })
export class ScreensModule {}
