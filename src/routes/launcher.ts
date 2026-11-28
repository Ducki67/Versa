import { Hono } from "hono";
import { config } from "../config";
import { errors } from "../core/errors";

const app = new Hono();

const DISTRIBUTIONS = [
  "https://epicgames-download1.akamaized.net/",
  "https://download.epicgames.com/",
  "https://download2.epicgames.com/",
  "https://download3.epicgames.com/",
  "https://download4.epicgames.com/",
  "https://fastly-download.epicgames.com/",
];

const CLOUD_DIR = "Builds/Fortnite/Content/CloudDir";
const FOREVER = "9999-12-31T23:59:59.999Z";

function manifestFor(platform: string): string {
  switch (platform.toLowerCase()) {
    case "ios":
      return config.manifests.ios;
    case "android":
      return config.manifests.android;
    default:
      throw errors.notFound();
  }
}

function buildVersion(manifest: string): string {
  return `${config.name}-${manifest.replace(/\.manifest$/i, "")}`;
}

app.get("/launcher/api/public/distributionpoints", (c) => c.json({ distributions: DISTRIBUTIONS }));
app.get("/launcher/api/public/distributionpoints/", (c) => c.json({ distributions: DISTRIBUTIONS }));

app.get("/launcher/api/public/assets/:platform/:catalogItemId/:appName", (c) => {
  const { platform, catalogItemId, appName } = c.req.param();
  const manifest = manifestFor(platform);
  return c.json({
    appName,
    labelName: c.req.query("label") ?? "Live",
    buildVersion: buildVersion(manifest),
    catalogItemId,
    expires: FOREVER,
    items: {
      MANIFEST: {
        signature: "",
        distribution: DISTRIBUTIONS[0],
        path: `${CLOUD_DIR}/${manifest}`,
        additionalDistributions: DISTRIBUTIONS.slice(1),
      },
    },
    assetId: appName,
  });
});

app.get("/launcher/api/public/assets/v2/platform/:platform/namespace/:namespace/catalogItem/:catalogItemId/app/:appName/label/:label", (c) => {
  const { platform, appName, label } = c.req.param();
  const manifest = manifestFor(platform);
  return c.json({
    elements: [
      {
        appName,
        labelName: label,
        buildVersion: buildVersion(manifest),
        hash: "",
        useSignedUrl: false,
        metadata: {},
        manifests: DISTRIBUTIONS.map((distribution) => ({ uri: `${distribution}${CLOUD_DIR}/${manifest}`, queryParams: [] })),
      },
    ],
  });
});

export default app;
