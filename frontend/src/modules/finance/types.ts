export type Kind = "income" | "expense" | "card";

export interface Share {
  user_id: string;
  basis_points: number;
  cents: number;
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
  /** Total digitado em versões antigas do app. Sem ele, vale a soma das compras. */
  typed_cents: number | null;
  /** Dia em que a fatura fecha e validade impressa. Só em cartão. */
  closing_day: number | null;
  expires_on: string | null;
  /** Compras que caem na fatura. Vazio no que não é cartão. */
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
  /** Fatura da 1ª parcela. */
  first_month: string;
  bought_on: string | null;
  /** Grupo com quem só esta compra é dividida. Vazio quando ela segue o cartão. */
  group_id: string | null;
  shares: Share[];
  paid: boolean;
}

export interface ItemDraft {
  id?: string;
  name: string;
  category: string;
  amount_cents: number;
  installments: number | null;
  bought_on: string | null;
  first_month: string | null;
  group_id: string | null;
  shares: { user_id: string; basis_points: number }[] | null;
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

export interface CardDraft {
  id?: string;
  name: string;
  owner_id: string;
  group_id: string | null;
  shares: { user_id: string; basis_points: number }[] | null;
  due_day: number;
  closing_day: number;
  expires_on: string | null;
}

/** Uma conta dividida entre mim e outra pessoa. */
export interface Debt {
  id: string;
  series_id: string;
  name: string;
  payer: string;
  /** Compra em cartão pessoal: quem paga é sempre o dono. */
  fixed: boolean;
  total_cents: number;
  /** Positivo: a pessoa me deve. */
  cents: number;
}

export interface Settlement {
  id: string;
  name: string;
  /** Já com os acertos feitos. Positivo: a pessoa me deve. */
  balance_cents: number;
  lines: Debt[];
  payments: { id: string; mine: boolean; amount_cents: number; created_at: string }[];
}

export interface MonthSettlement {
  people: Settlement[];
  /** Contas do grupo que ninguém marcou como pagas. */
  waiting: string[];
}
