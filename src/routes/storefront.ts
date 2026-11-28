import { Hono } from "hono";
import { buildCatalog, findOffer } from "../shop/catalog";
import { errors } from "../core/errors";

const app = new Hono();

app.get("/fortnite/api/storefront/v2/catalog", (c) => c.json(buildCatalog(c.get("build"))));

app.get("/fortnite/api/storefront/v2/keychain", (c) => c.json([]));

app.get("/fortnite/api/storefront/v2/gift/check_eligibility/recipient/:recipientId/offer/:offerId", (c) => {
  const offer = findOffer(decodeURIComponent(c.req.param("offerId")), c.get("build"));
  if (!offer || offer.kind !== "item") throw errors.offerNotFound(c.req.param("offerId"));
  return c.json({ price: offer.entry.prices[0], items: offer.entry.itemGrants });
});

export default app;
