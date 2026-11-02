/** Contexto do índice cego do CPF (`CryptoService.blindIndex`): nunca troque, ou os hashes mudam. */
export const CPF_HASH_CONTEXT = "cpf:v1";

/** Contexto do AAD do CPF cifrado: amarra o texto cifrado ao usuário dono. */
export const cpfAad = (userId: string) => `profile-cpf:${userId}`;
