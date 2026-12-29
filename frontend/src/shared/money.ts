// Dinheiro é sempre um inteiro em centavos.
const format = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

// "|| 0" evita mostrar "-R$ 0,00".
export const money = (cents: number) => format.format(cents / 100 || 0).replace(/\u00a0/g, " ");

/** Campo de valor no estilo de banco: os dígitos entram pela direita. */
export function centsFromTyping(text: string): number {
  const digits = text.replace(/\D/g, "").slice(0, 11);
  return digits === "" ? 0 : Number(digits);
}
