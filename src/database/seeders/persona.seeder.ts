import { and, eq, inArray, lt, sql } from "drizzle-orm";
import { CryptoService } from "@/infra/crypto";
import { schema } from "@/infra/database";
import { CPF_HASH_CONTEXT, cpfAad } from "@/modules/users/cpf-hash";
import { renderNotification } from "@/shared/notifications";
import type { Seeder } from "./seeder";

const {
  bankConnections,
  notificationSettings,
  notifications,
  onboardingSteps,
  planSubscriptions,
  planUsage,
  priceAlerts,
  profiles,
} = schema;

const DAY_MS = 86_400_000;

/**
 * Só para personas (`pnpm db:seed:personas`): o que faz do usuário alguém de verdade no app. O
 * perfil (nome, celular e, no banco local, o CPF), o plano e o uso do mês, as etapas do
 * onboarding e as preferências de notificação. Sem persona, não faz nada.
 */
export const PersonaSeeder: Seeder = {
  name: "PersonaSeeder",
  async run({ app, db, userId, now, today, random, persona, withCpf, log }) {
    if (!persona) return log("sem persona: nada a fazer");

    // O CPF é cifrado com a ENCRYPTION_KEY do ambiente: só grava onde a chave é a mesma da API
    // que vai ler (o banco local). Num banco remoto, o CPF fica vazio para a API não falhar.
    const cpf = withCpf
      ? (() => {
          const crypto = app.get(CryptoService, { strict: false });
          return {
            cpfEncrypted: crypto.encrypt(persona.cpf, cpfAad(userId)),
            cpfHash: crypto.blindIndex(persona.cpf, CPF_HASH_CONTEXT),
          };
        })()
      : {};
    await db
      .insert(profiles)
      .values({ userId, displayName: persona.name, phone: persona.phone, ...cpf })
      .onConflictDoUpdate({
        target: profiles.userId,
        set: { displayName: persona.name, phone: persona.phone, ...cpf },
      });

    await db
      .insert(planSubscriptions)
      .values({
        userId,
        planId: persona.plan,
        status: "active",
        source: "dev",
        billingPeriod: persona.billingPeriod,
        startedAt: new Date(now.getTime() - random.int(40, 380) * DAY_MS),
      })
      .onConflictDoNothing();

    const month = `${today.slice(0, 7)}-01`;
    const usage = [
      { counter: "ai_questions", used: persona.usage.aiQuestions },
      { counter: "simulation_runs", used: persona.usage.simulationRuns },
    ].filter((row) => row.used > 0);
    if (usage.length > 0) {
      await db.insert(planUsage).values(usage.map((row) => ({ userId, month, ...row })));
    }

    if (persona.onboarding === "complete") {
      await db.insert(onboardingSteps).values([
        {
          userId,
          step: "bank_connection",
          status: persona.banking ? "completed" : "skipped",
        },
        {
          userId,
          step: "investor_profile",
          status: persona.portfolio ? "completed" : "skipped",
        },
        { userId, step: "notification_channels", status: "completed" },
      ]);
    }

    const n = persona.notifications;
    await db.insert(notificationSettings).values({
      userId,
      pushEnabled: n.push,
      emailEnabled: n.email,
      budgetAlertsEnabled: n.budget,
      priceAlertsEnabled: n.price,
      unusualSpendingAlertsEnabled: n.unusual,
    });
    log(`${persona.name}: plano ${persona.plan}, onboarding ${persona.onboarding}`);
  },
};

/**
 * Fecha a caixa de entrada das personas: avisos de alerta de preço que disparou e de
 * consentimento perto de vencer (os de tetos e compras fora do padrão vêm da detecção do
 * `BankingSeeder`), e deixa só os mais recentes por ler, como numa conta em uso. Rode por último.
 */
export const PersonaNotificationsSeeder: Seeder = {
  name: "PersonaNotificationsSeeder",
  async run({ db, userId, now, random, persona, log }) {
    if (!persona) return log("sem persona: nada a fazer");

    const triggered = await db
      .select()
      .from(priceAlerts)
      .where(and(eq(priceAlerts.userId, userId), eq(priceAlerts.status, "triggered")));
    for (const alert of triggered) {
      const data = {
        alertId: alert.id,
        symbol: alert.symbol,
        direction: alert.direction as "buy" | "sell",
        targetPriceCents: alert.targetPriceCents,
        priceCents: alert.triggeredPriceCents ?? alert.targetPriceCents,
      };
      const rendered = renderNotification("price_alert_triggered", data);
      await db.insert(notifications).values({
        userId,
        type: "price_alert_triggered",
        title: rendered.title,
        body: rendered.body,
        data,
        dedupeKey: `seed:price-alert:${alert.id}`,
        createdAt: alert.triggeredAt ?? now,
      });
    }

    const soon = await db
      .select()
      .from(bankConnections)
      .where(
        and(
          eq(bankConnections.userId, userId),
          lt(bankConnections.consentExpiresAt, new Date(now.getTime() + 31 * DAY_MS)),
        ),
      );
    for (const connection of soon) {
      const expires = connection.consentExpiresAt!;
      const data = {
        connectionId: connection.id,
        institutionName: connection.institutionName,
        expiresOn: expires.toISOString().slice(0, 10),
        daysLeft: Math.max(0, Math.ceil((expires.getTime() - now.getTime()) / DAY_MS)),
      };
      const rendered = renderNotification("consent_expiring", data);
      await db.insert(notifications).values({
        userId,
        type: "consent_expiring",
        title: rendered.title,
        body: rendered.body,
        data,
        dedupeKey: `seed:consent:${connection.id}`,
        createdAt: new Date(now.getTime() - DAY_MS),
      });
    }

    // Tudo lido, menos os mais recentes.
    const all = await db
      .select({ id: notifications.id })
      .from(notifications)
      .where(eq(notifications.userId, userId))
      .orderBy(sql`${notifications.createdAt} desc, ${notifications.id} desc`);
    const unread = random.int(1, 4);
    const read = all.slice(unread).map((row) => row.id);
    if (read.length > 0) {
      await db
        .update(notifications)
        .set({ readAt: new Date(now.getTime() - 2 * 3_600_000) })
        .where(inArray(notifications.id, read));
    }
    log(`${all.length} avisos na caixa de entrada, ${Math.min(unread, all.length)} por ler`);
  },
};
