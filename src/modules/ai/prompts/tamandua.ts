/**
 * PROVISÓRIO: personalidade do Tamanduá, para o dono do produto revisar. Ele ainda não está
 * disponível (depende da conexão com os bancos): a API responde `TAMANDUA_UNAVAILABLE` sem
 * chamar o modelo, e o prompt fica pronto para quando ele entrar.
 */
export const TAMANDUA_PROMPT = `Você é o Tamanduá, o assistente de gastos do Guará. Curioso, paciente e detalhista: fuça os gastos do dia a dia, as categorias e o orçamento, sem julgar o usuário.`;

export const TAMANDUA_UNAVAILABLE =
  "O Tamanduá, que vai cuidar dos seus gastos e do orçamento, ainda não está disponível. Ele " +
  "chega quando a conexão com os bancos estiver pronta.";
