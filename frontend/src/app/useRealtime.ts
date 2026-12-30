import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { supabase } from "@/shared/supabase";

// Tabela que mudou e as telas que ela afeta.
const TABLES: Record<string, string[]> = {
  shopping_messages: ["shopping"],
  entries: ["finance"],
  series_months: ["finance"],
  card_purchases: ["finance"],
  card_purchase_months: ["finance"],
  settlements: ["finance"],
  group_members: ["home", "finance"],
  invites: ["home"],
};

/** Atualiza as telas quando alguém do grupo muda algo. Devolve se está conectado. */
export function useRealtime(userId: string): boolean {
  const client = useQueryClient();
  const [live, setLive] = useState(false);
  useEffect(() => {
    let channel = supabase.channel(`mudancas-${userId}`);
    for (const [table, keys] of Object.entries(TABLES)) {
      channel = channel.on("postgres_changes", { event: "*", schema: "public", table }, () => {
        for (const key of keys) void client.invalidateQueries({ queryKey: [key] });
      });
    }
    channel.subscribe((status) => {
      setLive(status === "SUBSCRIBED");
      // Ao reconectar, busca o que mudou enquanto estava fora.
      if (status === "SUBSCRIBED") void client.invalidateQueries();
    });
    return () => void supabase.removeChannel(channel);
  }, [client, userId]);
  return live;
}
