import { CryptoService } from "@/infra/crypto";
import { schema } from "@/infra/database";
import { CPF_HASH_CONTEXT, cpfAad } from "@/modules/users/cpf-hash";
import type { Persona } from "./data/personas";
import type { SeedContext, Seeder } from "./seeder";

const { notificationSettings, onboardingSteps, planSubscriptions, planUsage, profiles } = schema;

const DAY_MS = 86_400_000;

type PersonaContext = SeedContext & { persona: Persona };

/**
 * Só para personas (`pnpm db:seed:personas`): o que faz do usuário alguém de verdade no app. O
 * perfil (nome, celular e, no banco local, o CPF), o plano e o uso do mês, as etapas do
 * onboarding e as preferências de notificação. Sem persona, não faz nada.
 */
export const PersonaSeeder: Seeder = {
  name: "PersonaSeeder",
  async run(ctx) {
    const { persona, log } = ctx;
    if (!persona) return log("sem persona: nada a fazer");
    const personaContext = { ...ctx, persona };
    await saveProfile(personaContext);
    await savePlan(personaContext);
    await saveOnboarding(personaContext);
    await saveNotificationSettings(personaContext);
    log(`${persona.name}: plano ${persona.plan}, onboarding ${persona.onboarding}`);
  },
};

async function saveProfile(ctx: PersonaContext): Promise<void> {
  const { db, userId, persona } = ctx;
  const profile = { displayName: persona.name, phone: persona.phone, ...cpfFields(ctx) };
  await db
    .insert(profiles)
    .values({ userId, ...profile })
    .onConflictDoUpdate({ target: profiles.userId, set: profile });
}

/**
 * O CPF é cifrado com a ENCRYPTION_KEY do ambiente: só grava onde a chave é a mesma da API que
 * vai ler (o banco local). Num banco remoto, o CPF fica vazio para a API não falhar.
 */
function cpfFields({ app, userId, persona, withCpf }: PersonaContext) {
  if (!withCpf) return {};
  const crypto = app.get(CryptoService, { strict: false });
  return {
    cpfEncrypted: crypto.encrypt(persona.cpf, cpfAad(userId)),
    cpfHash: crypto.blindIndex(persona.cpf, CPF_HASH_CONTEXT),
  };
}

/** O plano e o que já foi usado dele no mês. */
async function savePlan({
  db,
  userId,
  now,
  today,
  random,
  persona,
}: PersonaContext): Promise<void> {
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
}

async function saveOnboarding({ db, userId, persona }: PersonaContext): Promise<void> {
  if (persona.onboarding !== "complete") return;
  await db.insert(onboardingSteps).values([
    { userId, step: "bank_connection", status: persona.banking ? "completed" : "skipped" },
    { userId, step: "investor_profile", status: persona.portfolio ? "completed" : "skipped" },
    { userId, step: "notification_channels", status: "completed" },
  ]);
}

async function saveNotificationSettings({ db, userId, persona }: PersonaContext): Promise<void> {
  const { push, email, budget, price, unusual } = persona.notifications;
  await db.insert(notificationSettings).values({
    userId,
    pushEnabled: push,
    emailEnabled: email,
    budgetAlertsEnabled: budget,
    priceAlertsEnabled: price,
    unusualSpendingAlertsEnabled: unusual,
  });
}
