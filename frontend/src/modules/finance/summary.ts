import type { Entry, Overview, Person } from "./types";

/** Uma pessoa pelo id, ou todas juntas. */
export type View = string;
export const TOGETHER: View = "together";

export interface Summary {
  income: number;
  shared: number;
  own: number;
  /** Parte de shared e own que está em faturas de cartão. */
  cards: number;
  otherGroups: number;
  left: number;
  /** Pessoas que não mostram as finanças: ficam fora da conta. */
  hidden: string[];
  categories: { name: string; cents: number }[];
}

const CARDS = "Cartões";

export function peopleIn(overview: Overview, view: View): Person[] {
  return overview.people.filter((p) => (view === TOGETHER ? p.active : p.id === view));
}

/** Quanto de um lançamento ou compra cabe às pessoas da visão. */
export function shareOf(entry: Pick<Entry, "shares">, ids: Set<string>): number {
  return entry.shares.reduce((sum, s) => sum + (ids.has(s.user_id) ? s.cents : 0), 0);
}

export const concerns = (entry: Entry, ids: Set<string>) => entry.shares.some((s) => ids.has(s.user_id));

/** Confere se a visão escolhida ainda existe. Sem escolha, mostra a própria pessoa. */
export function resolveView(overview: Overview, selected: View | null): View {
  const active = overview.people.filter((p) => p.active);
  const valid = selected === TOGETHER ? active.length > 1 : active.some((p) => p.id === selected);
  return selected && valid ? selected : active.find((p) => p.me)!.id;
}

export function summarize(overview: Overview, view: View): Summary {
  const people = peopleIn(overview, view);
  const counted = people.filter((p) => p.visible);
  const ids = new Set(counted.map((p) => p.id));
  const totals = { income: 0, shared: 0, own: 0, cards: 0 };
  const categories = new Map<string, number>();
  const addTo = (name: string, cents: number) => categories.set(name, (categories.get(name) ?? 0) + cents);

  for (const entry of overview.entries) {
    if (!concerns(entry, ids)) continue;
    const cents = shareOf(entry, ids);
    if (entry.kind === "income") {
      totals.income += cents;
      continue;
    }
    if (entry.kind === "card") {
      totals.cards += cents;
      let listed = 0;
      for (const item of entry.items) {
        const part = shareOf(item, ids);
        listed += part;
        addTo(item.category, part);
        if (entry.group_id || item.group_id) totals.shared += part;
        else totals.own += part;
      }
      // O que um total digitado tem além das compras.
      addTo(CARDS, cents - listed);
      if (entry.group_id) totals.shared += cents - listed;
      else totals.own += cents - listed;
      continue;
    }
    if (entry.group_id) totals.shared += cents;
    else totals.own += cents;
    addTo(entry.category ?? "Outros", cents);
  }

  const otherGroups = counted.reduce((sum, p) => sum + p.other_groups_cents, 0);

  return {
    ...totals,
    otherGroups,
    left: totals.income - totals.shared - totals.own - otherGroups,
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
