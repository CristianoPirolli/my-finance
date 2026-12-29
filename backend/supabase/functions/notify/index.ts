// Avisa os outros do grupo quando chegam itens ou recados.
//
// O app chama esta função depois de cada envio. Ela responde na hora, espera
// alguns segundos e pergunta ao banco se a pessoa parou de escrever. Só a
// chamada da última mensagem recebe a lista, então sai um aviso só.

import { withSupabase } from "npm:@supabase/server@^1";
import { generateRequestDetails } from "npm:web-push@^4";
import { buildMessage, isPushService, type PendingPush } from "./message.ts";

declare const EdgeRuntime: { waitUntil(promise: Promise<unknown>): void };

const WAIT_MS = 15_000;
const QUIET_SECONDS = 14;

const vapidDetails = {
  subject: Deno.env.get("VAPID_SUBJECT")!,
  publicKey: Deno.env.get("VAPID_PUBLIC_KEY")!,
  privateKey: Deno.env.get("VAPID_PRIVATE_KEY")!,
};

// deno-lint-ignore no-explicit-any
async function notify(admin: any, groupId: string, authorId: string) {
  await new Promise((resolve) => setTimeout(resolve, WAIT_MS));

  const { data, error } = await admin.rpc("claim_shopping_push", {
    p_group: groupId,
    p_author: authorId,
    p_quiet_seconds: QUIET_SECONDS,
  });
  if (error) throw error;
  if (!data) return;

  const push = data as PendingPush;
  const payload = JSON.stringify(buildMessage(push, groupId));

  await Promise.allSettled(push.subscriptions.map(async (sub) => {
    if (!isPushService(sub.endpoint)) return;
    const request = generateRequestDetails(
      { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
      payload,
      { vapidDetails, TTL: 12 * 60 * 60, urgency: "high" },
    );
    const response = await fetch(request.endpoint, {
      method: request.method,
      headers: request.headers as Record<string, string>,
      body: request.body as BodyInit,
      redirect: "error",
    });
    if (response.status === 404 || response.status === 410) {
      // O aparelho desinstalou o app ou desligou os avisos.
      await admin.from("push_subscriptions").delete().eq("endpoint", sub.endpoint);
    } else if (!response.ok) {
      console.error("push recusado", response.status, await response.text());
    }
  }));
}

export default {
  fetch: withSupabase({ auth: "user" }, async (req, ctx) => {
    const { group_id } = await req.json().catch(() => ({}));
    if (typeof group_id !== "string" || !/^[0-9a-f-]{36}$/i.test(group_id)) {
      return Response.json({ error: "group_id inválido" }, { status: 400 });
    }
    // Quem não é do grupo recebe a mesma resposta, e o banco não devolve nada.
    EdgeRuntime.waitUntil(
      notify(ctx.supabaseAdmin, group_id, ctx.userClaims!.id)
        .catch((error) => console.error("falha ao avisar", error)),
    );
    return Response.json({ ok: true }, { status: 202 });
  }),
};
