export type Kind = "income" | "expense" | "card";

export interface Share {
  user_id: string;
  basis_points: number;
  /** Vazio quando a fatura ainda não foi lançada. */
  cents: number | null;
}

export interface Entry {
  id: string;
  series_id: string;
  kind: Kind;
  name: string;
  category: string | null;
  owner_id: string;
  group_id: string | null;
  recurring: boolean;
  due_day: number;
  due_date: string;
  amount_cents: number | null;
  paid_at: string | null;
  paid_by: string | null;
  editable: boolean;
  shares: Share[];
  /** Total da fatura digitado à mão. Sem ele, vale a soma dos itens. */
  typed_cents: number | null;
  /** Itens da fatura. Vazio no que não é cartão. */
  items: Item[];
}

/** Uma compra no cartão, vista na fatura de um mês. */
export interface Item {
  id: string;
  name: string;
  category: string;
  /** Valor nesta fatura. */
  cents: number;
  /** Parcela que cai neste mês. Vazio em assinatura. */
  number: number | null;
  /** 1 = à vista. Vazio em assinatura. */
  installments: number | null;
  total_cents: number;
  /** Desta parcela até a última. */
  remaining_cents: number | null;
  last_month: string | null;
  started_before: boolean;
  paid: boolean;
}

export interface ItemDraft {
  id?: string;
  name: string;
  category: string;
  amount_cents: number;
  amount_is: "total" | "installment";
  installments: number | null;
  number: number;
}

export interface Person {
  id: string;
  name: string;
  me: boolean;
  visible: boolean;
  editable: boolean;
  /** Falso para quem saiu do grupo e ainda aparece em alguma divisão. */
  active: boolean;
  other_groups_cents: number;
  other_groups_missing: boolean;
}

export interface Overview {
  month: string;
  people: Person[];
  entries: Entry[];
}

export interface Category {
  id: string;
  name: string;
  fixed: boolean;
}

/** O que o app manda para criar ou alterar um lançamento. */
export interface EntryDraft {
  id?: string;
  kind: Kind;
  name: string;
  owner_id: string;
  group_id: string | null;
  amount_cents: number | null;
  category: string | null;
  due_day: number;
  recurring: boolean;
  shares: { user_id: string; basis_points: number }[] | null;
}
