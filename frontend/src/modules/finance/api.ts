import { useQuery } from "@tanstack/react-query";
import type { Month } from "@/shared/month";
import { rpc } from "@/shared/supabase";
import type { Category, EntryDraft, Overview } from "./types";

export const useOverview = (groupId: string | null, month: Month) =>
  useQuery({
    queryKey: ["finance", "overview", groupId, month],
    queryFn: () => rpc<Overview>("month_overview", { p_group: groupId, p_month: month }),
  });

export const useCategories = (groupId: string | null) =>
  useQuery({
    queryKey: ["finance", "categories", groupId],
    queryFn: () => rpc<Category[]>("list_categories", { p_group: groupId }),
  });

export const saveEntry = (entry: EntryDraft, month: Month) =>
  rpc<string>("save_entry", { p_entry: entry, p_month: month });
export const stopEntry = (id: string, month: Month) => rpc<void>("stop_entry", { p_id: id, p_month: month });
export const setCardBill = (series: string, month: Month, amount: number | null) =>
  rpc<void>("set_card_bill", { p_series: series, p_month: month, p_amount: amount });
export const setPaid = (series: string, month: Month, paid: boolean) =>
  rpc<void>("set_paid", { p_series: series, p_month: month, p_paid: paid });
export const addCategory = (groupId: string | null, name: string) =>
  rpc<void>("add_category", { p_group: groupId, p_name: name });
/** Nome vazio apaga a categoria. */
export const changeCategory = (id: string, name: string | null) =>
  rpc<void>("change_category", { p_id: id, p_name: name });
