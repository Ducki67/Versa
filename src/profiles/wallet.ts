import { errors } from "../core/errors";
import type { ProfileSession } from "./session";

const SPEND_ORDER = ["currency:mtxgiveaway", "currency:mtxcomplimentary", "currency:mtxpurchased"];

function currencyItems(session: ProfileSession): Array<[string, number]> {
  return Object.entries(session.items)
    .filter(([, item]) => SPEND_ORDER.includes(item.templateId.toLowerCase()))
    .sort(([, a], [, b]) => SPEND_ORDER.indexOf(a.templateId.toLowerCase()) - SPEND_ORDER.indexOf(b.templateId.toLowerCase()))
    .map(([itemId, item]) => [itemId, item.quantity]);
}

export function balance(session: ProfileSession): number {
  return currencyItems(session).reduce((total, [, quantity]) => total + quantity, 0);
}

export function spend(session: ProfileSession, amount: number) {
  if (amount <= 0) return;
  const owned = balance(session);
  if (owned < amount) throw errors.notEnoughMtx(amount, owned);
  let remaining = amount;
  for (const [itemId, quantity] of currencyItems(session)) {
    if (remaining === 0) break;
    const taken = Math.min(quantity, remaining);
    if (taken === 0) continue;
    session.setQuantity(itemId, quantity - taken);
    remaining -= taken;
  }
}
