import { Injectable } from "@nestjs/common";
import { PlannedExpensesService } from "@/modules/planned-expenses/planned-expenses.service";
import { monthKeyInSaoPaulo } from "@/shared/dates";
import type {
  PlannedExpenseSuggestionsScreenResponse,
  PlannedExpensesScreenResponse,
  SpendingProjectionScreenResponse,
} from "@/shared/schemas";
import {
  toPlannedExpensesScreen,
  toProjectionScreen,
  toSuggestionsScreen,
} from "./planned-expenses-screen.mapper";

/** Meses depois do atual que o seletor de Gastos oferece. */
const PROJECTED_MONTHS = 12;

/** Gastos futuros cadastrados, sugestões vindas do extrato e a previsão dos próximos meses. */
@Injectable()
export class PlannedExpensesScreenService {
  constructor(private readonly plannedExpenses: PlannedExpensesService) {}

  async getOverview(userId: string, now = new Date()): Promise<PlannedExpensesScreenResponse> {
    const { data } = await this.plannedExpenses.list(userId);
    return toPlannedExpensesScreen(data, monthKeyInSaoPaulo(now));
  }

  async getSuggestions(
    userId: string,
    now = new Date(),
  ): Promise<PlannedExpenseSuggestionsScreenResponse> {
    const { data } = await this.plannedExpenses.suggestions(userId, now);
    return toSuggestionsScreen(data);
  }

  async getProjection(userId: string, now = new Date()): Promise<SpendingProjectionScreenResponse> {
    const [projection, planned] = await Promise.all([
      this.plannedExpenses.projection(userId, { months: PROJECTED_MONTHS }, now),
      this.plannedExpenses.list(userId),
    ]);
    return toProjectionScreen(projection, planned.data.length);
  }
}
