// Um mês é o texto do dia 1: "2027-01-01". Sem Date no meio, não há erro de fuso.
export type Month = string;

const pad = (n: number) => String(n).padStart(2, "0");

export function today(now = new Date()): string {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export const monthOf = (date: string): Month => `${date.slice(0, 7)}-01`;

export function addMonths(month: Month, count: number): Month {
  const total = Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7)) - 1 + count;
  return `${Math.floor(total / 12)}-${pad((total % 12) + 1)}-01`;
}

const NAMES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho",
  "agosto", "setembro", "outubro", "novembro", "dezembro"];

export const monthName = (month: Month) => NAMES[Number(month.slice(5, 7)) - 1]!;

export function monthTitle(month: Month): string {
  const name = monthName(month);
  return `${name[0]!.toUpperCase()}${name.slice(1)} de ${month.slice(0, 4)}`;
}

/** "2027-01-05" vira "05/01". */
export const shortDate = (date: string) => `${date.slice(8, 10)}/${date.slice(5, 7)}`;
