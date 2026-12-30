import type { BankingProfile } from "../profiles";
import type { Random } from "../random";
import { INSTITUTIONS } from "./banking.catalog";
import type { SeedAccount, SeedBank } from "./banking.types";

const maskedNumber = (random: Random) => `•••• ${random.int(1000, 9999)}`;

interface GeneratedBanks {
  banks: SeedBank[];
  /** O nome do segundo banco aparece nas transferências mesmo de quem só conectou um. */
  bankNames: { main: string; other: string };
}

/** Os bancos da pessoa: o principal (conta, poupança e cartão) e, no perfil com dois, outro. */
export function generateBanks(random: Random, profile: BankingProfile): GeneratedBanks {
  const [first, second] = random.sample(INSTITUTIONS, 2) as [string, string];
  // Limite dos cartões acompanha a renda (o perfil padrão, de até R$ 16 mil, não muda).
  const limitScale = Math.min(Math.max(profile.incomeRange[1] / 16_000, 0.15), 2.5);
  const limitBetween = (min: number, max: number) =>
    Math.max(1, Math.round(random.int(min, max) * limitScale)) * 100_000;
  const account = (
    fields: Pick<SeedAccount, "key" | "bank" | "type" | "name">,
    creditLimit?: [number, number],
  ): SeedAccount => ({
    ...fields,
    maskedNumber: maskedNumber(random),
    creditLimitCents: creditLimit ? limitBetween(creditLimit[0], creditLimit[1]) : null,
  });

  // Tudo é sorteado mesmo para quem não tem a conta: a semente dá o mesmo conjunto.
  const checking = account({
    key: "a-checking",
    bank: first,
    type: "checking",
    name: "Conta corrente",
  });
  const savings = account({ key: "a-savings", bank: first, type: "savings", name: "Poupança" });
  const card = account(
    { key: "a-card", bank: first, type: "credit_card", name: "Cartão Platinum" },
    [12, 30],
  );
  const secondChecking = account({
    key: "b-checking",
    bank: second,
    type: "checking",
    name: "Conta digital",
  });
  const secondCard = account(
    { key: "b-card", bank: second, type: "credit_card", name: "Cartão Gold" },
    [5, 15],
  );

  const main: SeedBank = {
    key: "a",
    institution: first,
    accounts: profile.savings ? [checking, savings, card] : [checking, card],
  };
  const other: SeedBank = {
    key: "b",
    institution: second,
    accounts: [secondChecking, secondCard],
  };
  return {
    banks: profile.banks === 1 ? [main] : [main, other],
    bankNames: { main: first, other: second },
  };
}
