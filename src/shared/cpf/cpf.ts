/** CPF: só dígitos no fio e no banco; a máscara existe só para exibir. */

export const onlyDigits = (value: string): string => value.replace(/\D/g, "");

/** Dígito verificador do CPF (módulo 11) para os `length` primeiros dígitos de `base`. */
function checkDigit(base: string, length: number): number {
  let sum = 0;
  for (let i = 0; i < length; i += 1) sum += Number(base[i]) * (length + 1 - i);
  const rest = (sum * 10) % 11;
  return rest === 10 ? 0 : rest;
}

/** 11 dígitos, dígitos verificadores certos e não todos iguais (000.000.000-00 passa na conta). */
export function isValidCpf(value: string): boolean {
  if (!/^\d{11}$/.test(value) || /^(\d)\1{10}$/.test(value)) return false;
  return checkDigit(value, 9) === Number(value[9]) && checkDigit(value, 10) === Number(value[10]);
}

/** `***.456.789-**`: mostra só o miolo, o suficiente para a pessoa reconhecer o próprio CPF. */
export function maskCpf(value: string): string {
  return `***.${value.slice(3, 6)}.${value.slice(6, 9)}-**`;
}
