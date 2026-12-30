import { AssetCatalogSeeder } from "./asset-catalog.seeder";
import { BankingSeeder } from "./banking.seeder";
import { BelongingsSeeder } from "./belongings.seeder";
import { BudgetsSeeder } from "./budgets.seeder";
import { ChatSeeder } from "./chat.seeder";
import { GoalsSeeder } from "./goals.seeder";
import { InvestmentsSeeder } from "./investments.seeder";
import { InvestorProfileSeeder } from "./investor-profile.seeder";
import { PersonaNotificationsSeeder } from "./persona-notifications.seeder";
import { PersonaSeeder } from "./persona.seeder";
import { PlanSeeder } from "./plan.seeder";
import { PriceAlertsSeeder } from "./price-alerts.seeder";
import { ReferenceRatesSeeder } from "./reference-rates.seeder";
import type { Seeder } from "./seeder";
import { SimulationsSeeder } from "./simulations.seeder";

/**
 * Todos os seeders, na ordem em que dependem uns dos outros (como o `DatabaseSeeder` do
 * Laravel): globais primeiro, depois banco e lançamentos (os tetos saem deles), carteira,
 * simulações (usam as taxas e a carteira) e metas (usam posições e simulações).
 */
export const DATABASE_SEEDERS: readonly Seeder[] = [
  ReferenceRatesSeeder,
  AssetCatalogSeeder,
  PlanSeeder,
  PersonaSeeder,
  InvestorProfileSeeder,
  BankingSeeder,
  BudgetsSeeder,
  InvestmentsSeeder,
  BelongingsSeeder,
  SimulationsSeeder,
  GoalsSeeder,
  PriceAlertsSeeder,
  ChatSeeder,
  PersonaNotificationsSeeder,
];

export function findSeeder(name: string): Seeder | undefined {
  return DATABASE_SEEDERS.find((seeder) => seeder.name.toLowerCase() === name.toLowerCase());
}
