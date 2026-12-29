/** "leite, café" vira dois itens. A vírgula de "1,5 kg" não separa. */
export function splitItems(text: string): string[] {
  return text
    .split(/[\n;]|,(?!\d)|(?<!\d),/)
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => part.slice(0, 300));
}
