import type { INestApplication } from "@nestjs/common";
import request from "supertest";
import type { App } from "supertest/types";
import { monthKeyInSaoPaulo } from "@/shared/dates";
import { addMonthsToMonthKey } from "@/shared/planned-expenses";
import { createSpendingRig } from "./utils/spending";
import { type TestAuth, createTestApp, createUserFactory } from "./utils/test-app";

interface SuggestionBody {
  key: string;
  name: string;
  amountCents: number;
  months: string[];
}

interface ProjectedMonthBody {
  month: string;
  totalCents: number;
  subscriptionsCents: number;
  plannedCents: number;
  items: Array<{ kind: string; id: string; name: string; amountCents: number }>;
}

describe("gastos futuros (e2e)", () => {
  const users = createUserFactory();
  let app: INestApplication<App>;
  let auth: TestAuth;
  let rig: Awaited<ReturnType<typeof createSpendingRig>>;
  const current = monthKeyInSaoPaulo(new Date());
  const next = addMonthsToMonthKey(current, 1);

  beforeAll(async () => {
    ({ app, auth } = await createTestApp());
    rig = await createSpendingRig();
  });

  afterAll(async () => {
    await app?.close();
    await rig?.close();
    await users.cleanup();
  });

  async function seededUser() {
    const userId = await users.create();
    await rig.seedAndSync(userId);
    const authorization = `Bearer ${await auth.sign({ sub: userId })}`;
    const server = app.getHttpServer();
    return {
      get: (path: string) => request(server).get(path).set("Authorization", authorization),
      post: (path: string, body: object) =>
        request(server).post(path).set("Authorization", authorization).send(body),
      patch: (path: string, body: object) =>
        request(server).patch(path).set("Authorization", authorization).send(body),
      delete: (path: string) => request(server).delete(path).set("Authorization", authorization),
    };
  }

  const suggestions = async (api: Awaited<ReturnType<typeof seededUser>>) =>
    (await api.get("/v1/planned-expenses/suggestions").expect(200)).body.data as SuggestionBody[];

  it("sugere o aluguel que se repete todo mês, sem repetir as assinaturas", async () => {
    const api = await seededUser();
    const found = await suggestions(api);
    const rent = found.find((item) => item.name === "Imobiliária Centro");
    expect(rent).toMatchObject({ amountCents: 180_000 });
    expect(rent!.months.length).toBeGreaterThanOrEqual(3);
    for (const name of ["Netflix", "Spotify", "Smart Fit"]) {
      expect(found.some((item) => item.name === name)).toBe(false);
    }
  });

  it("aceitar a sugestão: vira gasto futuro, sai das sugestões e entra na projeção a partir do mês seguinte", async () => {
    const api = await seededUser();
    const rent = (await suggestions(api)).find((item) => item.name === "Imobiliária Centro")!;
    const end = addMonthsToMonthKey(current, 3);

    const created = await api
      .post("/v1/planned-expenses", {
        name: "Aluguel",
        amountCents: rent.amountCents,
        endMonth: end,
        merchantKey: rent.key,
      })
      .expect(201);
    expect(created.body).toMatchObject({
      name: "Aluguel",
      startMonth: next,
      endMonth: end,
      source: "detected",
    });
    expect((await suggestions(api)).some((item) => item.key === rent.key)).toBe(false);
    await api
      .post("/v1/planned-expenses", { name: "De novo", amountCents: 1, merchantKey: rent.key })
      .expect(409);

    const projection = await api.get("/v1/planned-expenses/projection?months=4").expect(200);
    expect(projection.body.currentMonth).toBe(current);
    const months = projection.body.months as ProjectedMonthBody[];
    // O mês atual nunca entra; o aluguel vai até o fim e não passa dele.
    expect(months.map((m) => m.month)).toEqual(
      [1, 2, 3, 4].map((n) => addMonthsToMonthKey(current, n)),
    );
    expect(months.map((m) => m.plannedCents)).toEqual([180_000, 180_000, 180_000, 0]);
    // Assinaturas ativas (Netflix, Spotify...) somam todo mês.
    expect(months[0]!.subscriptionsCents).toBeGreaterThan(0);
    expect(months[0]!.totalCents).toBe(months[0]!.subscriptionsCents + months[0]!.plannedCents);

    // Apagar o que veio da sugestão não a traz de volta.
    await api.delete(`/v1/planned-expenses/${created.body.id}`).expect(204);
    expect((await api.get("/v1/planned-expenses").expect(200)).body.data).toEqual([]);
    expect((await suggestions(api)).some((item) => item.key === rent.key)).toBe(false);
  });

  it("dispensar a sugestão: não volta; dispensar uma que não existe é 404", async () => {
    const api = await seededUser();
    const rent = (await suggestions(api)).find((item) => item.name === "Imobiliária Centro")!;
    await api
      .post("/v1/planned-expenses/suggestions/dismiss", { merchantKey: rent.key })
      .expect(204);
    expect((await suggestions(api)).some((item) => item.key === rent.key)).toBe(false);
    await api
      .post("/v1/planned-expenses/suggestions/dismiss", { merchantKey: "nada parecido" })
      .expect(404);
  });

  it("manual: cadastro com fim, validação dos meses, edição e exclusão", async () => {
    const api = await seededUser();
    await api
      .post("/v1/planned-expenses", { name: "Carro", amountCents: 150_000, endMonth: current })
      .expect(422);
    await api
      .post("/v1/planned-expenses", {
        name: "Carro",
        amountCents: 150_000,
        startMonth: addMonthsToMonthKey(current, 3),
        endMonth: addMonthsToMonthKey(current, 2),
      })
      .expect(422);

    const car = await api
      .post("/v1/planned-expenses", {
        name: "Parcela do carro",
        amountCents: 150_000,
        endMonth: "2031-06",
      })
      .expect(201);
    expect(car.body).toMatchObject({ startMonth: next, endMonth: "2031-06", source: "manual" });

    const edited = await api
      .patch(`/v1/planned-expenses/${car.body.id}`, { amountCents: 160_000, endMonth: null })
      .expect(200);
    expect(edited.body).toMatchObject({ amountCents: 160_000, endMonth: null });

    const projection = await api.get("/v1/planned-expenses/projection?months=60").expect(200);
    const months = projection.body.months as ProjectedMonthBody[];
    expect(months).toHaveLength(60);
    expect(months.every((m) => m.items.some((item) => item.id === car.body.id))).toBe(true);

    await api.delete(`/v1/planned-expenses/${car.body.id}`).expect(204);
    await api.delete(`/v1/planned-expenses/${car.body.id}`).expect(404);
    await api.get("/v1/planned-expenses/projection?months=61").expect(422);
  });

  it("outra conta não vê, não altera e não apaga os gastos futuros, nem na projeção", async () => {
    const owner = await seededUser();
    const car = await owner
      .post("/v1/planned-expenses", { name: "Parcela do carro", amountCents: 150_000 })
      .expect(201);

    const other = await seededUser();
    expect((await other.get("/v1/planned-expenses").expect(200)).body.data).toEqual([]);
    const projection = await other.get("/v1/planned-expenses/projection?months=2").expect(200);
    const months = projection.body.months as ProjectedMonthBody[];
    expect(months.every((m) => m.items.every((item) => item.id !== car.body.id))).toBe(true);
    await other.patch(`/v1/planned-expenses/${car.body.id}`, { amountCents: 1 }).expect(404);
    await other.delete(`/v1/planned-expenses/${car.body.id}`).expect(404);

    const mine = (await owner.get("/v1/planned-expenses").expect(200)).body.data as Array<{
      id: string;
      amountCents: number;
    }>;
    expect(mine).toEqual([expect.objectContaining({ id: car.body.id, amountCents: 150_000 })]);
  });
});
