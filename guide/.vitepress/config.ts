import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type HeadConfig } from 'vitepress';

const SITE = 'https://guide.gstbill.in';
const SITE_NAME = 'Simple Invoicing Guide';
const OG_IMAGE = `${SITE}/og.png`;

/** `sales/invoices.md` → `/sales/invoices`, `ledgers/index.md` → `/ledgers/`, matching `cleanUrls`. */
function pageUrl(relativePath: string): string {
  const path = relativePath.replace(/(^|\/)index\.md$/, '$1').replace(/\.md$/, '');
  return `${SITE}/${path}`;
}

/** Tells search engines what the product is, so the guide can show as a software result. */
const SOFTWARE_JSON_LD = JSON.stringify({
  '@context': 'https://schema.org',
  '@type': 'SoftwareApplication',
  name: 'Simple Invoicing',
  applicationCategory: 'BusinessApplication',
  operatingSystem: 'Web, Windows, macOS, Linux, Android, iOS',
  description:
    'Free, open-source GST billing software for Indian small businesses: GST invoices, quotations, credit notes, e-way bills, GSTR-1 JSON export, inventory, ledgers and UPI payments.',
  url: 'https://gstbill.in',
  downloadUrl: 'https://github.com/nikhilb2/simple-invoicing-free-gst-billing-software',
  license: 'https://opensource.org/licenses/MIT',
  offers: { '@type': 'Offer', price: '0', priceCurrency: 'INR', description: 'Free to self-host' },
});

const GUIDE_DIR = join(dirname(fileURLToPath(import.meta.url)), '..');

/**
 * Sitemap `<lastmod>` for a page URL: the date of the last git commit that touched its .md file.
 * Returns undefined (no `<lastmod>` at all, never a made-up date) when git, the history or the
 * file is not available, for example in a Docker build that has no .git.
 */
function gitLastmod(url: string): string | undefined {
  try {
    const path = url.replace(/^\//, '').replace(/(^|\/)$/, '$1index');
    const file = join(GUIDE_DIR, `${path}.md`);
    if (!existsSync(file)) return undefined;
    const out = execFileSync('git', ['log', '-1', '--format=%cI', '--', file], {
      cwd: GUIDE_DIR,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
    return out && !Number.isNaN(Date.parse(out)) ? out : undefined;
  } catch {
    return undefined;
  }
}

export default defineConfig({
  title: SITE_NAME,
  // Short suffix so page titles stay under ~60 characters in search results.
  titleTemplate: ':title | Simple Invoicing',
  description: 'How to use Simple Invoicing, free and open-source GST billing software for India: GST invoices, GSTR-1, stock, ledgers and payments.',
  lang: 'en-IN',
  cleanUrls: true,
  lastUpdated: false,
  // Left off on purpose: VitePress's own git lookup throws when the git binary is missing,
  // which would break a Docker build. The sitemap dates come from gitLastmod() instead.
  sitemap: {
    hostname: SITE,
    lastmodDateOnly: true,
    transformItems: (items) => items.map((item) => ({ ...item, lastmod: gitLastmod(item.url) })),
  },
  head: [
    ['link', { rel: 'icon', href: '/favicon.svg', type: 'image/svg+xml' }],
    ['meta', { property: 'og:site_name', content: SITE_NAME }],
    ['meta', { property: 'og:type', content: 'website' }],
    ['meta', { property: 'og:locale', content: 'en_IN' }],
    ['meta', { property: 'og:image', content: OG_IMAGE }],
    ['meta', { property: 'og:image:width', content: '1200' }],
    ['meta', { property: 'og:image:height', content: '630' }],
    ['meta', { name: 'twitter:card', content: 'summary_large_image' }],
    ['meta', { name: 'twitter:image', content: OG_IMAGE }],
    ['script', { type: 'application/ld+json' }, SOFTWARE_JSON_LD],
  ],
  // Per-page canonical and share tags. VitePress already writes <title> and the
  // description meta from each page's frontmatter.
  transformHead({ pageData, title, description }): HeadConfig[] {
    if (pageData.isNotFound) return [['meta', { name: 'robots', content: 'noindex' }]];
    const url = pageUrl(pageData.relativePath);
    return [
      ['link', { rel: 'canonical', href: url }],
      ['meta', { property: 'og:url', content: url }],
      ['meta', { property: 'og:title', content: title }],
      ['meta', { property: 'og:description', content: description }],
      ['meta', { name: 'twitter:title', content: title }],
      ['meta', { name: 'twitter:description', content: description }],
    ];
  },
  themeConfig: {
    logo: '/favicon.svg',
    siteTitle: 'Simple Invoicing Guide',
    search: { provider: 'local' },
    outline: { level: [2, 3], label: 'On this page' },
    nav: [
      { text: 'Quick start', link: '/getting-started/' },
      { text: 'Troubleshooting', link: '/help/faq' },
      { text: 'Open the app', link: 'https://app.gstbill.in' },
    ],
    socialLinks: [{ icon: 'github', link: 'https://github.com/nikhilb2/simple-invoicing-free-gst-billing-software' }],
    sidebar: [
      {
        text: 'Getting started',
        items: [
          { text: 'Quick start', link: '/getting-started/' },
          { text: 'Finding your way around', link: '/getting-started/tour' },
          { text: 'Company setup', link: '/getting-started/company-setup' },
          { text: 'Financial years', link: '/getting-started/financial-years' },
          { text: 'Companies, roles and team', link: '/getting-started/team' },
        ],
      },
      {
        text: 'Sales',
        items: [
          { text: 'Invoices', link: '/sales/invoices' },
          { text: 'Send and share', link: '/sales/sending' },
          { text: 'Invoice Feed', link: '/sales/invoice-feed' },
          { text: 'Quotations and proforma', link: '/sales/quotations' },
          { text: 'Delivery challans', link: '/sales/delivery-challans' },
          { text: 'Invoice Dues', link: '/sales/dues' },
          { text: 'Credit and debit notes', link: '/sales/credit-notes' },
          { text: 'Cash and bank', link: '/sales/cash-bank' },
        ],
      },
      {
        text: 'Catalogue',
        items: [
          { text: 'Products and stock', link: '/catalogue/products' },
          { text: 'Serial numbers and IMEIs', link: '/catalogue/serials' },
          { text: 'Manufacturing', link: '/catalogue/manufacturing' },
        ],
      },
      { text: 'Ledgers', items: [{ text: 'Customers and suppliers', link: '/ledgers/' }] },
      {
        text: 'Reports and GST',
        items: [
          { text: 'Dashboard', link: '/reports/dashboard' },
          { text: 'Analytics', link: '/reports/analytics' },
          { text: 'Day Book', link: '/reports/day-book' },
          { text: 'Tax Ledger', link: '/reports/tax-ledger' },
          { text: 'GSTR-1 filing', link: '/reports/gstr1' },
          { text: 'GSTR-3B worksheet', link: '/reports/gstr3b' },
          { text: 'CMP-08 and GSTR-4 (composition)', link: '/reports/cmp08-gstr4' },
        ],
      },
      { text: 'Marketplace', items: [{ text: 'Trade surplus stock', link: '/marketplace/' }] },
      {
        text: 'Settings',
        items: [
          { text: 'Overview', link: '/settings/' },
          { text: 'Printing and paper size', link: '/settings/printing' },
          { text: 'Composition scheme', link: '/settings/composition-scheme' },
          { text: 'Document templates', link: '/settings/templates' },
          { text: 'Template variables', link: '/settings/template-variables' },
          { text: 'Sales persons', link: '/settings/sales-persons' },
          { text: 'Email', link: '/settings/email' },
          { text: 'Backups', link: '/settings/backups' },
        ],
      },
      {
        text: 'Integrations',
        items: [
          { text: 'AI assistants', link: '/integrations/ai-assistants' },
          { text: 'API and API keys', link: '/integrations/api' },
          { text: 'Run your own copy', link: '/integrations/self-hosting' },
        ],
      },
      {
        text: 'Help',
        items: [
          { text: 'Troubleshooting', link: '/help/faq' },
          { text: 'Glossary', link: '/help/glossary' },
          { text: 'Free billing software compared', link: '/help/free-billing-software-comparison' },
          { text: 'Move from Tally', link: '/help/tally-alternative' },
        ],
      },
    ],
    docFooter: { prev: 'Previous', next: 'Next' },
    footer: { message: 'Screenshots show a made-up demo business.', copyright: 'Open source under the MIT licence.' },
  },
});
