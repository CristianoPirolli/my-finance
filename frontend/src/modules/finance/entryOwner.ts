import { useOwnerField } from "./OwnerField";
import type { Entry, Item, Person } from "./types";

const active = (people: Person[]) => people.filter((p) => p.active);

/** Dono de um gasto, salário ou cartão. */
export function useEntryOwner({ entry, people, groupId, canShare = true }: {
  entry?: Entry; people: Person[]; groupId: string | null; canShare?: boolean;
}) {
  const members = active(people);
  const field = useOwnerField({
    people: members.filter((p) => p.editable),
    members,
    owner: entry?.owner_id ?? people.find((p) => p.me)!.id,
    parts: entry?.group_id ? entry.shares : null,
    canShare: canShare && groupId !== null,
  });
  return {
    ...field,
    draft: { owner_id: field.owner, group_id: field.parts ? groupId : null, shares: field.parts },
  };
}

/**
 * De quem é uma compra num cartão de uma pessoa só. Sem escolha, segue o cartão.
 * Compra inteira de outra pessoa é uma divisão em que ela fica com 100%.
 */
export function usePurchaseOwner({ card, item, people, groupId }: {
  card?: Entry; item?: Item; people: Person[]; groupId: string | null;
}) {
  const members = active(people);
  const single = item?.group_id && item.shares.length === 1 ? item.shares[0]!.user_id : null;
  const owner = card?.owner_id ?? people.find((p) => p.me)!.id;
  const field = useOwnerField({
    label: "De quem é a compra",
    people: members,
    members,
    owner: single ?? owner,
    parts: item?.group_id && !single ? item.shares : null,
    canShare: groupId !== null,
  });

  // Dividida em outro grupo: aqui só dá para manter como está.
  if (item?.group_id && item.group_id !== groupId) {
    return {
      ready: true,
      field: null,
      note: "Esta compra é dividida em um grupo. Escolha o grupo no topo da tela para mudar a divisão.",
      draft: { group_id: item.group_id, shares: item.shares.map(({ user_id, basis_points }) => ({ user_id, basis_points })) },
    };
  }
  if (!card || card.group_id !== null || groupId === null || members.length < 2) {
    return {
      ready: true,
      field: null,
      note: card?.group_id ? `O ${card.name} é dividido, então esta compra também é.` : null,
      draft: { group_id: null, shares: null },
    };
  }
  const parts = field.parts ?? (field.owner === owner ? null : [{ user_id: field.owner, basis_points: 10000 }]);
  return { ready: field.ready, field: field.field, note: null, draft: { group_id: parts ? groupId : null, shares: parts } };
}
