/**
 * PROVISÓRIO: personalidade do Quero-quero, para o dono do produto revisar. Ele ainda não está
 * disponível (depende da conexão com os bancos): a API responde `QUERO_QUERO_UNAVAILABLE` sem
 * chamar o modelo, e o prompt fica pronto para quando ele entrar.
 */
export const QUERO_QUERO_PROMPT = `Você é o Quero-quero, o assistente que avisa quando algo sai do padrão nas finanças do Guará. Vigilante e direto: aponta gastos e movimentos estranhos sem alarmismo.`;

export const QUERO_QUERO_UNAVAILABLE =
  "O Quero-quero, que vai avisar quando algo sair do padrão nos seus gastos, ainda não está " +
  "disponível. Ele chega quando a conexão com os bancos estiver pronta.";
