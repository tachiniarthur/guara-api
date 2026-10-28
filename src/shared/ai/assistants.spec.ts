import { SPECIALIST_IDS, mentionedAssistant } from "./assistants";

describe("menções a assistentes", () => {
  it("reconhece com e sem acento e hífen, e pega a primeira", () => {
    expect(mentionedAssistant("@pacu quanto tenho?")).toBe("pacu");
    expect(mentionedAssistant("fala @Onça, e @pacu")).toBe("onca");
    expect(mentionedAssistant("@quero-quero")).toBe("quero_quero");
    expect(mentionedAssistant("@quero_quero")).toBe("quero_quero");
    expect(mentionedAssistant("@queroquero tem algo estranho?")).toBe("quero_quero");
    expect(mentionedAssistant("@Tamanduá")).toBe("tamandua");
  });

  it("e-mail ou @ desconhecido não é menção", () => {
    expect(mentionedAssistant("meu email é a@b.com")).toBeNull();
    expect(mentionedAssistant("@fulano oi")).toBeNull();
    expect(mentionedAssistant("sem menção")).toBeNull();
  });

  it("a Capivara chama todos menos ela", () => {
    expect(SPECIALIST_IDS).toEqual([
      "capivara",
      "pacu",
      "caramelo",
      "onca",
      "tamandua",
      "quero_quero",
    ]);
  });
});
