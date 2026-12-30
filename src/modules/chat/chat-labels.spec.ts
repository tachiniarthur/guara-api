import { conversationGroup, messageTimeLabel, startedLabel } from "./chat-labels";

const now = new Date("2026-11-17T15:00:00-03:00");

describe("rótulos das conversas", () => {
  it.each([
    ["2026-11-17T10:00:00-03:00", { key: "today", label: "Hoje" }],
    ["2026-11-16T23:30:00-03:00", { key: "yesterday", label: "Ontem" }],
    ["2026-11-11T08:00:00-03:00", { key: "week", label: "Esta semana" }],
    ["2026-11-10T08:00:00-03:00", { key: "2026-11", label: "Novembro" }],
    ["2026-10-03T08:00:00-03:00", { key: "2026-10", label: "Outubro" }],
    ["2025-10-03T08:00:00-03:00", { key: "2025-10", label: "Outubro de 2025" }],
  ])("agrupa %s", (instant, group) => {
    expect(conversationGroup(new Date(instant), now)).toEqual(group);
  });

  it.each([
    // 22h30 de ontem no Brasil, já hoje em UTC.
    ["2026-11-17T01:30:00Z", "ontem", "Ontem, 22:30"],
    ["2026-11-17T13:05:00-03:00", "13:05", "Hoje, 13:05"],
    ["2026-11-12T08:00:00-03:00", "quinta", "12 de nov, 08:00"],
    ["2026-10-03T08:00:00-03:00", "3 out", "3 de out, 08:00"],
    ["2025-10-03T08:00:00-03:00", "3 out 2025", "3 de out de 2025, 08:00"],
  ])(
    "diz quando foi %s, no dia de São Paulo e com o ano quando é outro",
    (instant, time, started) => {
      expect(messageTimeLabel(new Date(instant), now)).toBe(time);
      expect(startedLabel(new Date(instant), now)).toBe(started);
    },
  );
});
