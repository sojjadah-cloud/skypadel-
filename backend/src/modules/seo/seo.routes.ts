import { Router } from 'express';
import { prisma } from '../../common/prisma.js';
import { env } from '../../config/env.js';
import { getSetting } from '../settings/settings.service.js';

export const seoRouter = Router();

const xmlEscape = (s: string) => s.replace(/[<>&'"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' })[c]!);

seoRouter.get('/sitemap.xml', async (_req, res) => {
  const [products, categories] = await Promise.all([
    prisma.product.findMany({ where: { status: 'ACTIVE' }, select: { slug: true, updatedAt: true } }),
    prisma.productCategory.findMany({ where: { isActive: true }, select: { slug: true, updatedAt: true } }),
  ]);
  const base = env.PUBLIC_SITE_URL.replace(/\/$/, '');
  const urls = [
    { loc: '/', priority: '1.0' },
    { loc: '/book', priority: '0.9' },
    { loc: '/store', priority: '0.8' },
    { loc: '/about', priority: '0.6' },
    { loc: '/contact', priority: '0.6' },
    ...categories.map((c) => ({ loc: `/store/category/${c.slug}`, lastmod: c.updatedAt, priority: '0.6' })),
    ...products.map((p) => ({ loc: `/store/product/${p.slug}`, lastmod: p.updatedAt, priority: '0.7' })),
  ];
  const body = urls
    .map((u) => {
      const alt = ['en', 'ar']
        .map((l) => `<xhtml:link rel="alternate" hreflang="${l}" href="${xmlEscape(`${base}${u.loc}${u.loc.includes('?') ? '&' : '?'}lang=${l}`)}"/>`)
        .join('');
      const lastmod = 'lastmod' in u && u.lastmod ? `<lastmod>${(u.lastmod as Date).toISOString()}</lastmod>` : '';
      return `<url><loc>${xmlEscape(base + u.loc)}</loc>${lastmod}<priority>${u.priority}</priority>${alt}</url>`;
    })
    .join('');
  res.type('application/xml').send(
    `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">${body}</urlset>`,
  );
});

seoRouter.get('/robots.txt', (_req, res) => {
  const base = env.PUBLIC_SITE_URL.replace(/\/$/, '');
  res.type('text/plain').send(`User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /account\nDisallow: /checkout\nDisallow: /api/\n\nSitemap: ${base}/sitemap.xml\n`);
});

/** LocalBusiness JSON-LD built from the editable contact settings (no invented fields). */
seoRouter.get('/api/seo/local-business', async (_req, res) => {
  const contact = await getSetting('contact');
  const courts = await prisma.court.findMany({ where: { isActive: true }, include: { availability: true }, take: 1 });
  const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  const fmt = (m: number) => `${String(Math.floor((m % 1440) / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  const hours = (courts[0]?.availability ?? [])
    .filter((a) => !a.isClosed)
    .map((a) => ({ '@type': 'OpeningHoursSpecification', dayOfWeek: days[a.dayOfWeek - 1], opens: fmt(a.openMinute), closes: fmt(a.closeMinute) }));
  res.json({
    '@context': 'https://schema.org',
    '@type': 'SportsActivityLocation',
    name: 'SKY PADEL',
    url: env.PUBLIC_SITE_URL,
    telephone: contact.phone,
    sameAs: [contact.instagram].filter(Boolean),
    address: { '@type': 'PostalAddress', addressLocality: 'Sohar', addressCountry: 'OM' },
    image: `${env.PUBLIC_SITE_URL.replace(/\/$/, '')}/brand/logo.png`,
    openingHoursSpecification: hours,
  });
});
