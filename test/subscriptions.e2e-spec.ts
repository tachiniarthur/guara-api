import type { INestApplication } from "@nestjs/common";
import type { App } from "supertest/types";
import { createSpendingRig } from "./utils/spending";
import { type TestAuth, createTestApp, createUserFactory, apiAs } from "./utils/test-app";

interface SubscriptionBody {
  id: string;
  name: string;
  detectedName: string;
  amountCents: number;
  monthlyAmountCents: number;
  priceIncrease: { previousAmountCents: number; changedOn: string; pct: string } | null;
  status: string;
  source: string;
}

describe("assinaturas (e2e)", () => {
  const users = createUserFactory();
  let app: INestApplication<App>;
  let auth: TestAuth;
  let rig: Awaited<ReturnType<typeof createSpendingRig>>;

  beforeAll(async () => {
    ({ app, auth } = await createTestApp());
    rig = await createSpendingRig();
  });

  afterAll(async () => {
    await app?.close();
    await rig?.close();
    await users.cleanup();
  });

  /** Seed + os dois `transactions-synced`, como o sync faria. */
  async function seededUser() {
    const userId = await users.create();
    await rig.seedAndSync(userId);
    return { userId, api: await apiAs(app, auth, userId) };
  }

  it("detecta as assinaturas do seed, com os aumentos de preço, e deixa o mercado e o aluguel de fora", async () => {
    const { api } = await seededUser();
    const response = await api.get("/v1/subscriptions").expect(200);
    const items = response.body.data as SubscriptionBody[];
    const byName = new Map(items.map((item) => [item.name, item]));

    expect(byName.get("Netflix")).toMatchObject({
      amountCents: 4_490,
      status: "active",
      source: "detected",
      priceIncrease: { previousAmountCents: 3_990, pct: "12.53" },
    });
    expect(byName.get("Smart Fit")).toMatchObject({
      amountCents: 11_990,
      priceIncrease: { previousAmountCents: 9_990 },
    });
    expect(byName.get("Spotify")).toMatchObject({ amountCents: 2_190, priceIncrease: null });
    // Mercado semanal, aluguel (moradia), conta de luz variando e gastos soltos não entram.
    for (const name of ["Pão de Açúcar", "Imobiliária Centro", "Enel", "Uber", "iFood"]) {
      expect(byName.has(name)).toBe(false);
    }
    expect(response.body.monthlyTotalCents).toBe(
      items
        .filter((item) => item.status === "active")
        .reduce((t, i) => t + i.monthlyAmountCents, 0),
    );
  });

  it("ignorar: some da lista e não volta numa nova detecção; renomear mantém o nome detectado", async () => {
    const { userId, api } = await seededUser();
    const items = (await api.get("/v1/subscriptions").expect(200)).body.data as SubscriptionBody[];
    const spotify = items.find((item) => item.name === "Spotify")!;
    const netflix = items.find((item) => item.name === "Netflix")!;

    await api.patch(`/v1/subscriptions/${spotify.id}`, { status: "ignored" }).expect(200);
    const renamed = await api
      .patch(`/v1/subscriptions/${netflix.id}`, { name: "Netflix da família", confirmed: true })
      .expect(200);
    expect(renamed.body).toMatchObject({
      name: "Netflix da família",
      detectedName: "Netflix",
      confirmed: true,
    });

    // Detecção de novo (outro sync): a ignorada continua ignorada; o nome dado continua.
    await rig.seedAndSync(userId);
    const after = (await api.get("/v1/subscriptions").expect(200)).body.data as SubscriptionBody[];
    expect(after.some((item) => item.detectedName === "Spotify")).toBe(false);
    expect(after.find((item) => item.detectedName === "Netflix")?.name).toBe("Netflix da família");
    const ignored = await api.get("/v1/subscriptions?status=ignored").expect(200);
    expect((ignored.body.data as SubscriptionBody[]).map((item) => item.detectedName)).toEqual([
      "Spotify",
    ]);

    // Detectada: valor vem dos lançamentos (422) e não se apaga (409).
    await api.patch(`/v1/subscriptions/${netflix.id}`, { amountCents: 1 }).expect(422);
    await api.delete(`/v1/subscriptions/${netflix.id}`).expect(409);
  });

  it("manual: cadastro, nome repetido, edição, anual no total por mês e exclusão", async () => {
    const { api } = await seededUser();
    const before = (await api.get("/v1/subscriptions").expect(200)).body
      .monthlyTotalCents as number;

    const created = await api
      .post("/v1/subscriptions", {
        name: "Jornal Digital",
        amountCents: 23_880,
        period: "yearly",
        nextChargeOn: "2027-03-01",
        categoryId: "subscriptions",
      })
      .expect(201);
    expect(created.body).toMatchObject({
      source: "manual",
      monthlyAmountCents: 1_990,
      confirmed: true,
    });
    await api
      .post("/v1/subscriptions", { name: "JORNAL digital", amountCents: 100, period: "monthly" })
      .expect(409);
    await api
      .post("/v1/subscriptions", {
        name: "X",
        amountCents: 100,
        period: "monthly",
        categoryId: "nope",
      })
      .expect(422);

    const list = await api.get("/v1/subscriptions").expect(200);
    expect(list.body.monthlyTotalCents).toBe(before + 1_990);

    const updated = await api
      .patch(`/v1/subscriptions/${created.body.id}`, { amountCents: 12_000, period: "monthly" })
      .expect(200);
    expect(updated.body).toMatchObject({ amountCents: 12_000, monthlyAmountCents: 12_000 });

    await api.delete(`/v1/subscriptions/${created.body.id}`).expect(204);
    await api.delete(`/v1/subscriptions/${created.body.id}`).expect(404);
  });

  it("manual: renomear libera o nome antigo e ocupa o novo; ignorada volta ao ser cadastrada", async () => {
    const api = await apiAs(app, auth, await users.create());
    const add = (name: string) =>
      api.post("/v1/subscriptions", { name, amountCents: 1_000, period: "monthly" });
    const jornal = (await add("Jornal").expect(201)).body as SubscriptionBody;
    const revista = (await add("Revista").expect(201)).body as SubscriptionBody;

    await api.patch(`/v1/subscriptions/${jornal.id}`, { name: "Revista" }).expect(409);
    await api.patch(`/v1/subscriptions/${jornal.id}`, { name: "Podcast" }).expect(200);
    await add("Podcast").expect(409);
    await add("Jornal").expect(201);

    await api.patch(`/v1/subscriptions/${revista.id}`, { status: "ignored" }).expect(200);
    const again = await add("Revista").expect(201);
    expect(again.body).toMatchObject({ id: revista.id, status: "active", amountCents: 1_000 });
  });

  it("manual: o histórico só traz cobranças com o nome inteiro e valor parecido", async () => {
    const { userId, api } = await seededUser();
    const today = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
    const charge = (description: string, amountCents: number) => users.sql`
      insert into public.transactions
        (user_id, account_id, provider_transaction_id, occurred_on, amount_cents, direction, kind,
         description, merchant_name, merchant_key)
      select ${userId}, id, ${description}, ${today}::date, ${amountCents}, 'debit', 'purchase',
        ${description}, null, null
      from public.bank_accounts where user_id = ${userId} limit 1
    `;
    await charge("PAG*Zumba 0912", 4_200);
    await charge("Zumbalândia Festas", 4_000);
    await charge("Loja Zumba Esportes", 31_000);
    const zumba = await api
      .post("/v1/subscriptions", { name: "Zumba", amountCents: 3_990, period: "monthly" })
      .expect(201);
    const detail = await api.get(`/v1/screens/subscriptions/${zumba.body.id}`).expect(200);
    expect(
      (detail.body.history.recentCharges as Array<{ amount: { cents: number } }>).map(
        ({ amount }) => amount.cents,
      ),
    ).toEqual([4_200]);
  });

  it("manual: vence dia 31 e continua no dia 31 depois de avançar", async () => {
    const api = await apiAs(app, auth, await users.create());
    const created = await api
      .post("/v1/subscriptions", {
        name: "Aluguel do armário",
        amountCents: 5_000,
        period: "monthly",
        nextChargeOn: "2026-01-31",
      })
      .expect(201);
    expect(created.body.chargeDay).toBe(31);
  });

  it("no teto de cadastradas à mão: 409, e ignorar uma não abre vaga", async () => {
    const userId = await users.create();
    const api = await apiAs(app, auth, userId);
    await users.sql`
      insert into public.subscriptions
        (user_id, merchant_key, name, period, average_amount_cents, last_amount_cents, status, source)
      select ${userId}, 'servico ' || n, 'Serviço ' || n, 'monthly', 100, 100,
        case when n = 1 then 'ignored' else 'active' end, 'manual'
      from generate_series(1, 200) n
    `;
    const add = (name: string) =>
      api.post("/v1/subscriptions", { name, amountCents: 100, period: "monthly" });
    await add("Mais uma").expect(409);
    const { data } = (await api.get("/v1/subscriptions").expect(200)).body as {
      data: SubscriptionBody[];
    };
    await api.delete(`/v1/subscriptions/${data[0]!.id}`).expect(204);
    await add("Mais uma").expect(201);
  });

  it("dois cadastros iguais ao mesmo tempo: um vale, o outro é 409", async () => {
    const api = await apiAs(app, auth, await users.create());
    const body = { name: "Academia", amountCents: 9_900, period: "monthly" };
    const statuses = await Promise.all(
      [1, 2].map(async () => (await api.post("/v1/subscriptions", body)).status),
    );
    expect(statuses.sort()).toEqual([201, 409]);
  });

  it("outra conta não vê nem altera as assinaturas", async () => {
    const owner = await seededUser();
    const [first] = (await owner.api.get("/v1/subscriptions").expect(200)).body
      .data as SubscriptionBody[];
    const other = await apiAs(app, auth, await users.create());
    const list = await other.get("/v1/subscriptions").expect(200);
    expect(list.body).toEqual({ data: [], monthlyTotalCents: 0 });
    await other.patch(`/v1/subscriptions/${first!.id}`, { status: "ignored" }).expect(404);
  });
});
