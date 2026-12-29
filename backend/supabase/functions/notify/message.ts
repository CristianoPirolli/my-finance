// Parte pura da notificação: texto do aviso e checagem do destino.

export interface PendingPush {
  author: string;
  group: string;
  items: string[];
  notes: string[];
  subscriptions: { endpoint: string; p256dh: string; auth: string }[];
}

const PUSH_HOSTS = [
  "web.push.apple.com",
  "fcm.googleapis.com",
  "updates.push.services.mozilla.com",
];

/** O endereço vem do aparelho da pessoa, então só aceitamos serviços de push conhecidos. */
export function isPushService(endpoint: string): boolean {
  try {
    const url = new URL(endpoint);
    return url.protocol === "https:" && url.port === "" &&
      (PUSH_HOSTS.includes(url.hostname) ||
        url.hostname.endsWith(".push.apple.com") ||
        url.hostname.endsWith(".notify.windows.com"));
  } catch {
    return false;
  }
}

/** Monta um aviso só para tudo o que chegou junto. */
export function buildMessage(push: PendingPush, groupId: string) {
  const lines = [...push.notes];
  if (push.items.length > 0) {
    const shown = push.items.slice(0, 6).join(", ");
    const rest = push.items.length - 6;
    lines.push(`Comprar: ${shown}${rest > 0 ? ` e mais ${rest}` : ""}`);
  }
  const body = lines.join("\n");
  return {
    title: `${push.author} · ${push.group}`,
    body: body.length > 300 ? `${body.slice(0, 299)}…` : body,
    groupId,
  };
}
