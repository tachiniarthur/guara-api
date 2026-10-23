import { type HistoryMessage, historyWindow } from "./history";

const user = (text: string): HistoryMessage => ({ role: "user", text });
const bot = (text: string): HistoryMessage => ({ role: "assistant", text });

describe("janela do histórico", () => {
  it("cabe tudo: junta respostas seguidas (Capivara e quem ela chamou)", () => {
    expect(
      historyWindow([user("oi"), bot("Olá!"), bot("Sou o Pacu."), user("e aí?")], 1_000),
    ).toEqual([user("oi"), bot("Olá!\n\nSou o Pacu."), user("e aí?")]);
  });

  it("corta turnos inteiros, dos mais antigos, e começa numa mensagem do usuário", () => {
    const long = "x".repeat(300); // 100 tokens
    const messages = [user(long), bot(long), user(long), bot(long), user("agora")];
    // Teto de 250: cabem o turno atual (2) e o anterior (200); o primeiro (200) não.
    expect(historyWindow(messages, 250)).toEqual([user(long), bot(long), user("agora")]);
  });

  it("o turno atual entra mesmo maior que o teto; vazios e resposta órfã saem", () => {
    const huge = "y".repeat(3_000);
    expect(historyWindow([bot("órfã"), user("antes"), bot(""), user(huge)], 10)).toEqual([
      user(huge),
    ]);
  });
});
