import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DATA_PATH = path.join(ROOT, 'data', 'daily-rates.json');
const SITEMAP_PATH = path.join(ROOT, 'sitemap.xml');

const USD_SERVICES = [
  { name: 'ChatGPT Plus', usd: 20, category: 'AI' },
  { name: 'Claude Pro', usd: 20, category: 'AI' },
  { name: 'GitHub Copilot', usd: 10, category: '開発' },
  { name: 'Notion Plus / クラウド系', usd: 10, category: '業務' }
];

async function fetchJson(url) {
  const res = await fetch(url, {
    headers: { 'User-Agent': 'kurashi-tools-daily-updater/1.0' },
    signal: AbortSignal.timeout(10000)
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} from ${url}`);
  }
  return res.json();
}

async function fetchRates() {
  try {
    const d = await fetchJson('https://api.frankfurter.dev/v1/latest?base=USD&symbols=JPY,EUR');
    if (d?.rates?.JPY && d?.rates?.EUR) {
      return {
        usdJpy: Number(d.rates.JPY),
        eurUsd: Number(d.rates.EUR),
        eurJpy: Number(d.rates.JPY) / Number(d.rates.EUR),
        source: 'Frankfurter (ECB参考レート)',
        rateDate: d.date || new Date().toISOString().slice(0, 10)
      };
    }
    throw new Error('Unexpected Frankfurter payload');
  } catch (err) {
    console.warn('Primary FX API failed, trying fallback:', err.message);
    const d = await fetchJson('https://open.er-api.com/v6/latest/USD');
    if (d?.rates?.JPY && d?.rates?.EUR) {
      return {
        usdJpy: Number(d.rates.JPY),
        eurUsd: Number(d.rates.EUR),
        eurJpy: Number(d.rates.JPY) / Number(d.rates.EUR),
        source: 'ExchangeRate-API',
        rateDate: new Date().toISOString().slice(0, 10)
      };
    }
    throw new Error('Unexpected fallback payload');
  }
}

async function updateSitemap(today) {
  try {
    const xml = await fs.readFile(SITEMAP_PATH, 'utf8');
    const updated = xml.replace(/<lastmod>[^<]*<\/lastmod>/g, `<lastmod>${today}</lastmod>`);
    if (updated !== xml) {
      await fs.writeFile(SITEMAP_PATH, updated, 'utf8');
    }
  } catch (err) {
    console.warn('Sitemap update skipped:', err.message);
  }
}

async function main() {
  const today = new Date().toISOString().slice(0, 10);
  await fs.mkdir(path.dirname(DATA_PATH), { recursive: true });

  let rates;
  try {
    rates = await fetchRates();
  } catch (err) {
    console.warn('All FX APIs failed; preserving existing data if present:', err.message);
    try {
      const existing = JSON.parse(await fs.readFile(DATA_PATH, 'utf8'));
      console.log('Kept existing daily-rates.json from', existing.updatedAt);
      return;
    } catch {
      throw err;
    }
  }

  const usdJpy = Math.round(rates.usdJpy * 100) / 100;
  const eurJpy = Math.round(rates.eurJpy * 100) / 100;

  const payload = {
    updatedAt: today,
    rateDate: rates.rateDate,
    source: rates.source,
    usdJpy,
    eurJpy,
    usdServices: USD_SERVICES.map((svc) => ({
      name: svc.name,
      category: svc.category,
      usd: svc.usd,
      jpyMonthly: Math.round(svc.usd * usdJpy),
      jpyYearly: Math.round(svc.usd * usdJpy * 12)
    }))
  };

  await fs.writeFile(DATA_PATH, JSON.stringify(payload, null, 2) + '\n', 'utf8');
  await updateSitemap(today);
  console.log(`Updated daily-rates.json: USD/JPY=${usdJpy}, EUR/JPY=${eurJpy} (${rates.source})`);
}

main().catch((err) => {
  console.error('Daily update failed:', err);
  process.exit(1);
});
