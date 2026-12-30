import { Module } from "@nestjs/common";
import { PlannedExpensesModule } from "@/modules/planned-expenses/planned-expenses.module";
import { PlannedExpensesScreenController } from "./planned-expenses-screen.controller";
import { PlannedExpensesScreenService } from "./planned-expenses-screen.service";

@Module({
  imports: [PlannedExpensesModule],
  controllers: [PlannedExpensesScreenController],
  providers: [PlannedExpensesScreenService],
})
export class PlannedExpensesScreenModule {}
