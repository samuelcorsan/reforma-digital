const repo = 'https://github.com/samuelcorsan/reforma-digital';

const productionHost = process.env.VERCEL_PROJECT_PRODUCTION_URL;
export const siteUrl = new URL(
  process.env.APP_ORIGIN ||
    (productionHost ? `https://${productionHost}` : 'http://localhost:3000'),
);
export const links = {
  repo,
  license: `${repo}/blob/main/LICENSE`,
};
