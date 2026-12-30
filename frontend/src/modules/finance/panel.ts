import { type Month, monthOf } from "@/shared/month";
import { peopleIn, type Summary, type View } from "./summary";
import type { Item, Overview } from "./types";

/** Quanto do que entra já tem destino. Sem salário, não há porcentagem. */
export function usage(summary: Summary): { committed: number; percent: number | null } {
  const committed = summary.income - summary.left;
  return { committed, percent: summary.income > 0 ? Math.round((committed / summary.income) * 100) : null };
}

/** Dias do mês que ainda faltam, contando hoje. */
export function daysLeft(month: Month, today: string): number {
  const days = new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0).getDate();
  if (monthOf(today) < month) return days;
  if (monthOf(today) > month) return 0;
  return days - Number(today.slice(8, 10)) + 1;
}

export interface Running extends Item {
  card: string;
  /** Parte da pessoa no que falta pagar, desta fatura até a última. */
  remaining: number;
}

/** Compras parceladas em andamento, da que acaba antes para a que acaba depois. */
export function runningInstallments(overview: Overview, view: View): Running[] {
  const ids = new Set(peopleIn(overview, view).filter((p) => p.visible).map((p) => p.id));
  return overview.entries
    .flatMap((entry) => entry.items
      .filter((item) => (item.installments ?? 1) > 1)
      .map((item) => {
        const points = item.shares.reduce((sum, s) => sum + (ids.has(s.user_id) ? s.basis_points : 0), 0);
        return { ...item, card: entry.name, remaining: Math.round(((item.remaining_cents ?? 0) * points) / 10000) };
      }))
    .filter((item) => item.remaining > 0)
    .sort((a, b) => a.last_month!.localeCompare(b.last_month!) || b.remaining - a.remaining);
}
