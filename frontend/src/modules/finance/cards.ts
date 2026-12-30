import { addMonths, type Month, monthOf } from "@/shared/month";

const daysIn = (month: Month) => new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0).getDate();

/** A maioria dos cartões fecha uns 7 dias antes de vencer. Serve de sugestão. */
export const defaultClosing = (dueDay: number) => (dueDay > 7 ? dueDay - 7 : dueDay + 23);

/**
 * Fatura em que cai a 1ª parcela. A compra feita no dia do fechamento já vai
 * para a fatura seguinte. Quando o cartão fecha depois do dia em que vence
 * (fecha 28, vence 5), a fatura fechada num mês vence no outro.
 */
export function firstBill(boughtOn: string, dueDay: number, closingDay: number): Month {
  const month = monthOf(boughtOn);
  const closes = Math.min(closingDay, daysIn(month));
  const closed = Number(boughtOn.slice(8, 10)) >= closes ? 1 : 0;
  return addMonths(month, closed + (closingDay < dueDay ? 0 : 1));
}

export const billDueDate = (month: Month, dueDay: number) =>
  `${month.slice(0, 8)}${String(Math.min(dueDay, daysIn(month))).padStart(2, "0")}`;

/** O cartão vale até o fim do mês impresso nele. */
export function expiry(expiresOn: string | null, today: string): "ok" | "soon" | "expired" {
  if (!expiresOn) return "ok";
  const now = monthOf(today);
  if (expiresOn < now) return "expired";
  return expiresOn <= addMonths(now, 2) ? "soon" : "ok";
}

export const shortExpiry = (expiresOn: string) => `${expiresOn.slice(5, 7)}/${expiresOn.slice(0, 4)}`;
