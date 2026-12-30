import { useQuery } from "@tanstack/react-query";
import type { Month } from "@/shared/month";
import { rpc } from "@/shared/supabase";
import type { CardDraft, Category, EntryDraft, ItemDraft, MonthSettlement, Overview } from "./types";

export const useOverview = (groupId: string | null, month: Month) =>
  useQuery({
    queryKey: ["finance", "overview", groupId, month],
    queryFn: () => rpc<Overview>("month_overview", { p_group: groupId, p_month: month }),
  });

export const useForecast = (groupId: string | null, from: Month, count: number) =>
  useQuery({
    queryKey: ["finance", "forecast", groupId, from, count],
    queryFn: () => rpc<Overview[]>("months_overview", { p_group: groupId, p_from: from, p_count: count }),
  });

export const useCategories = (groupId: string | null) =>
  useQuery({
    queryKey: ["finance", "categories", groupId],
    queryFn: () => rpc<Category[]>("list_categories", { p_group: groupId }),
  });

export const saveEntry = (entry: EntryDraft, month: Month) =>
  rpc<string>("save_entry", { p_entry: entry, p_month: month });
export const saveCard = (card: CardDraft, month: Month) => rpc<string>("save_card", { p_card: card, p_month: month });
export const stopEntry = (id: string, month: Month) => rpc<void>("stop_entry", { p_id: id, p_month: month });
export const setCardBill = (series: string, month: Month, amount: number | null) =>
  rpc<void>("set_card_bill", { p_series: series, p_month: month, p_amount: amount });
export const setPaid = (series: string, month: Month, paid: boolean) =>
  rpc<void>("set_paid", { p_series: series, p_month: month, p_paid: paid });
export const saveItem = (series: string, item: ItemDraft, month: Month) =>
  rpc<string>("save_card_purchase", { p_card: series, p_purchase: item, p_month: month });
export const stopItem = (id: string, month: Month) => rpc<void>("stop_purchase", { p_id: id, p_month: month });
export const deleteItem = (id: string, month: Month) => rpc<void>("delete_purchase", { p_id: id, p_month: month });
export const setItemPaid = (id: string, month: Month, paid: boolean) =>
  rpc<void>("set_purchase_paid", { p_id: id, p_month: month, p_paid: paid });
export const addCategory = (groupId: string | null, name: string) =>
  rpc<void>("add_category", { p_group: groupId, p_name: name });
/** Nome vazio apaga a categoria. */
export const changeCategory = (id: string, name: string | null) =>
  rpc<void>("change_category", { p_id: id, p_name: name });

export const useSettlement = (groupId: string, month: Month) =>
  useQuery({
    queryKey: ["finance", "settlement", groupId, month],
    queryFn: () => rpc<MonthSettlement>("month_settlement", { p_group: groupId, p_month: month }),
  });
/** balance é o saldo que está na tela. Se ele mudou, o banco recusa. */
export const settleUp = (groupId: string, month: Month, person: string, balance: number) =>
  rpc<void>("settle_up", { p_group: groupId, p_month: month, p_person: person, p_balance: balance });
export const undoSettlement = (id: string) => rpc<void>("undo_settlement", { p_id: id });
export const setPayer = (series: string, month: Month, from: string, to: string) =>
  rpc<void>("set_payer", { p_series: series, p_month: month, p_from: from, p_to: to });
