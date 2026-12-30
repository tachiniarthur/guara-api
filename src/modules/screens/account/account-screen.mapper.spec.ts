import type { AccountBalance } from "@/modules/accounts/accounts.service";
import type { Connection } from "@/modules/connections/connections.service";
import { PLANS } from "@/shared/plans";
import type { InvestorProfile, MeResponse } from "@/shared/schemas";
import { toProfileScreen, toShell } from "./account-screen.mapper";

const NOW = new Date("2026-10-12T15:00:00Z"); // meio-dia em São Paulo

const user = {
  displayName: "Marina Duarte",
  phone: "+5511987654321",
  cpfMasked: "***.456.789-**",
} as MeResponse;

const connection: Connection = {
  id: "11111111-1111-4111-8111-111111111111",
  institutionName: "Banco Aurora",
  status: "active",
  consentExpiresAt: "2027-09-23T12:00:00.000Z",
  lastSyncedAt: "2026-10-12T14:30:00.000Z",
};

describe("toShell", () => {
  const sources = { user, plan: PLANS.plus, connectionCount: 2, unreadNotifications: 3 };

  it("primeiro nome, iniciais e bancos contra o limite do plano", () => {
    expect(toShell(sources)).toEqual({
      firstName: "Marina",
      fullName: "Marina Duarte",
      initials: "MD",
      banksLabel: "2 de 4 bancos conectados",
      unreadNotifications: 3,
    });
  });

  it("sem nome e sem plano, não inventa nada", () => {
    const shell = toShell({
      ...sources,
      user: { ...user, displayName: " " },
      plan: null,
      connectionCount: 1,
    });
    expect(shell).toMatchObject({
      firstName: null,
      fullName: null,
      initials: null,
      banksLabel: "1 banco conectado",
    });
  });
});

describe("toProfileScreen", () => {
  const sources = {
    user,
    plan: PLANS.plus,
    investor: { label: "Moderado", createdAt: "2026-09-23T15:00:00.000Z" } as InvestorProfile,
    banks: [connection],
    accounts: [
      { connectionId: connection.id, type: "credit_card" },
      { connectionId: connection.id, type: "checking" },
      { connectionId: "outra", type: "savings" },
    ] as AccountBalance[],
  };

  it("mostra a conexão com o que ela traz e as datas prontas", () => {
    const { banks, investorProfile } = toProfileScreen(sources, NOW);
    expect(investorProfile?.detail).toBe("Respondido em 23 set 2026 · vale só para Investimentos");
    expect(banks).toMatchObject({
      planName: "Plus",
      usageLabel: "1 de 4",
      remainingLabel: "Você ainda tem 3 conexões no seu plano",
    });
    expect(banks.connections[0]).toMatchObject({
      health: "working",
      scope: ["Conta", "Cartão de crédito"],
      lastSyncedLabel: "Hoje, 11:30",
      consentExpiresLabel: "23/09/2027",
    });
  });

  it("avisa quando a autorização está terminando e quando o plano não tem mais conexões", () => {
    const expiring: Connection = {
      ...connection,
      status: "expiring",
      consentExpiresAt: "2026-10-26T12:00:00.000Z",
      lastSyncedAt: null,
    };
    const { banks } = toProfileScreen({ ...sources, plan: PLANS.basic, banks: [expiring] }, NOW);
    expect(banks.remainingLabel).toBe("Você já usa todas as conexões do seu plano");
    expect(banks.connections[0]).toMatchObject({ health: "attention", lastSyncedLabel: "—" });
    expect(banks.connections[0]!.message[1]).toEqual({ text: "26 de outubro", isEmphasized: true });
  });
});
