import test from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluateMathExpression,
  isSafePublicHttpUrl,
  lookupCbnExchangeRateFromRows,
  normalizeCbnCurrencyName,
  parseBingRssResults,
  parseGoogleNewsRssResults,
  reconcileLedgerItems,
  unwrapBingNewsUrl,
} from './liveWebTools';

test('normalizeCbnCurrencyName normalizes ISO codes and common labels', () => {
  assert.equal(normalizeCbnCurrencyName('usd'), 'US DOLLAR');
  assert.equal(normalizeCbnCurrencyName('GBP'), 'POUNDS STERLING');
  assert.equal(normalizeCbnCurrencyName('eur'), 'EURO');
});

test('lookupCbnExchangeRateFromRows matches exact dates and falls back to nearest preceding business day for weekends', () => {
  const sampleRows = [
    {
      currency: 'US DOLLAR',
      ratedate: '2025-05-20',
      buyingrate: '1589.4571',
      centralrate: '1589.9571',
      sellingrate: '1590.4571',
    },
    {
      currency: 'US DOLLAR',
      ratedate: '2025-07-11',
      buyingrate: '1531.2000',
      centralrate: '1531.7000',
      sellingrate: '1532.2000',
    },
    {
      currency: 'US DOLLAR',
      ratedate: '2025-07-14',
      buyingrate: '1533.0000',
      centralrate: '1533.5000',
      sellingrate: '1534.0000',
    },
  ];

  const exact = lookupCbnExchangeRateFromRows(sampleRows, 'USD', '2025-05-20');
  assert.equal(exact.ok, true);
  assert.equal(exact.exactDateMatch, true);
  assert.equal(exact.rateDate, '2025-05-20');
  assert.equal(exact.centralRate, 1589.9571);

  const weekend = lookupCbnExchangeRateFromRows(sampleRows, 'USD', '2025-07-12');
  assert.equal(weekend.ok, true);
  assert.equal(weekend.exactDateMatch, false);
  assert.equal(weekend.rateDate, '2025-07-11');
  assert.equal(weekend.centralRate, 1531.7);
});

test('parseBingRssResults extracts structured search items, decodes XML entities, and unwraps Bing News apiclick links', () => {
  const xml = `<?xml version="1.0"?><rss><channel>
    <item>
      <title>Nigeria Tax Act 2025 &amp; WHT Regulations</title>
      <link>http://www.bing.com/news/apiclick.aspx?ref=FexRss&amp;url=https%3a%2f%2fexample.ng%2ftax-act-2025</link>
      <description><![CDATA[Consultancy &amp; professional services rates updated.]]></description>
    </item>
  </channel></rss>`;

  const items = parseBingRssResults(xml);
  assert.equal(items.length, 1);
  assert.equal(items[0].title, 'Nigeria Tax Act 2025 & WHT Regulations');
  assert.equal(items[0].url, 'https://example.ng/tax-act-2025');
  assert.ok(items[0].snippet.includes('Consultancy & professional services'));
  assert.equal(
    unwrapBingNewsUrl('https://direct.example.com/article'),
    'https://direct.example.com/article'
  );
});

test('parseGoogleNewsRssResults parses source attribution and links cleanly', () => {
  const xml = `<?xml version="1.0"?><rss><channel>
    <item>
      <title>Overview Of 2024 Withholding Tax Regulations - Legal 500</title>
      <link>https://news.google.com/rss/articles/abc123</link>
      <pubDate>Tue, 01 Dec 2026 08:36:29 GMT</pubDate>
      <source url="https://www.legal500.com">Legal 500</source>
    </item>
  </channel></rss>`;

  const items = parseGoogleNewsRssResults(xml);
  assert.equal(items.length, 1);
  assert.equal(items[0].title, 'Overview Of 2024 Withholding Tax Regulations - Legal 500');
  assert.ok(items[0].snippet.includes('Legal 500'));
});

test('isSafePublicHttpUrl rejects localhost and private IP ranges', () => {
  assert.equal(isSafePublicHttpUrl('https://www.cbn.gov.ng/rates'), true);
  assert.equal(isSafePublicHttpUrl('http://127.0.0.1:3000/secret'), false);
  assert.equal(isSafePublicHttpUrl('http://169.254.169.254/latest/meta-data'), false);
  assert.equal(isSafePublicHttpUrl('http://10.0.0.1/admin'), false);
  assert.equal(isSafePublicHttpUrl('file:///etc/passwd'), false);
});

test('evaluateMathExpression calculates financial math accurately and rejects unsafe identifiers', () => {
  const fx = evaluateMathExpression('45 * 1589.9571', 2);
  assert.equal(fx.ok, true);
  assert.equal(fx.result, 71548.07);

  const sum = evaluateMathExpression('850,000 + 500,000 + 320,000 + 37,125 + 15,000 + 162,000', 2);
  assert.equal(sum.ok, true);
  assert.equal(sum.result, 1884125);

  const unsafe = evaluateMathExpression('process.exit(1)', 2);
  assert.equal(unsafe.ok, false);
});

test('reconcileLedgerItems sums revenues and deductions cleanly without deducting eliminated transfers', () => {
  const res = reconcileLedgerItems([
    { label: 'INV-001 Base Fee', amount: 5000000, category: 'revenue' },
    { label: 'Stripe Payout', amount: 3180000, category: 'revenue' },
    { label: 'Director Loan Outflow', amount: 1200000, category: 'eliminated_transfer' },
    { label: 'Return of unused funds', amount: 450000, category: 'eliminated_transfer' },
    { label: 'TechHub IT', amount: 850000, category: 'deduction' },
    { label: 'Lex & Co Legal', amount: 500000, category: 'deduction' },
    { label: 'Shoprite Groceries', amount: 80000, category: 'disallowed' },
  ]);
  assert.equal(res.adjustedGrossRevenue, 8180000);
  assert.equal(res.eliminatedTransfers, 1650000);
  assert.equal(res.totalAllowableDeductions, 1350000);
  assert.equal(res.totalDisallowedExpenses, 80000);
  assert.equal(res.netTaxableProfit, 6830000);
});
