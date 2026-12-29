import type { Entry, Overview, Person } from "./types";

/** Uma pessoa pelo id, ou todas juntas. */
export type View = string;
export const TOGETHER: View = "together";

export interface Summary {
  income: number;
  shared: number;
  own: number;
  otherGroups: number;
  left: number;
  /** Faturas que faltam: a sobra real é menor do que a mostrada. */
  missing: string[];
  /** Pessoas que não mostram as finanças: ficam fora da conta. */
  hidden: string[];
  categories: { name: string; cents: number }[];
}

const CARDS = "Cartões";

export function peopleIn(overview: Overview, view: View): Person[] {
  return overview.people.filter((p) => (view === TOGETHER ? p.active : p.id === view));
}

/** Quanto do lançamento cabe às pessoas da visão. */
export function shareOf(entry: Entry, ids: Set<string>): number {
  return entry.shares.reduce((sum, s) => sum + (ids.has(s.user_id) ? s.cents ?? 0 : 0), 0);
}

export const concerns = (entry: Entry, ids: Set<string>) => entry.shares.some((s) => ids.has(s.user_id));

export function summarize(overview: Overview, view: View): Summary {
  const people = peopleIn(overview, view);
  const counted = people.filter((p) => p.visible);
  const ids = new Set(counted.map((p) => p.id));
  const totals = { income: 0, shared: 0, own: 0 };
  const missing: string[] = [];
  const categories = new Map<string, number>();

  for (const entry of overview.entries) {
    if (!concerns(entry, ids)) continue;
    const cents = shareOf(entry, ids);
    if (entry.kind === "income") {
      totals.income += cents;
      continue;
    }
    if (entry.amount_cents === null) {
      missing.push(entry.name);
      continue;
    }
    if (entry.group_id) totals.shared += cents;
    else totals.own += cents;
    const name = entry.kind === "card" ? CARDS : entry.category ?? "Outros";
    categories.set(name, (categories.get(name) ?? 0) + cents);
  }

  const otherGroups = counted.reduce((sum, p) => sum + p.other_groups_cents, 0);
  for (const p of counted) {
    if (p.other_groups_missing) missing.push(p.me ? "uma fatura de outro grupo seu" : `uma fatura de outro grupo de ${p.name}`);
  }

  return {
    ...totals,
    otherGroups,
    left: totals.income - totals.shared - totals.own - otherGroups,
    missing,
    hidden: people.filter((p) => !p.visible).map((p) => p.name),
    categories: [...categories]
      .map(([name, cents]) => ({ name, cents }))
      .filter((c) => c.cents > 0)
      .sort((a, b) => b.cents - a.cents),
  };
}

/** Divide 100% em partes iguais, em pontos-base. A sobra vai para os primeiros. */
export function evenSplit(ids: string[]): { user_id: string; basis_points: number }[] {
  const base = Math.floor(10000 / ids.length);
  const extra = 10000 - base * ids.length;
  return ids.map((user_id, i) => ({ user_id, basis_points: base + (i < extra ? 1 : 0) }));
}

/** "33,34" vira 3334. Devolve null se não for uma porcentagem válida. */
export function parsePercent(text: string): number | null {
  const clean = text.trim().replace(",", ".");
  if (clean === "") return 0;
  if (!/^\d{1,3}(\.\d{0,2})?$/.test(clean)) return null;
  const points = Math.round(Number(clean) * 100);
  return points <= 10000 ? points : null;
}

export const formatPercent = (points: number) => String(points / 100).replace(".", ",");
