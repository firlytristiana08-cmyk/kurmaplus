import { SITE_ORIGIN } from "#lib/seo";
import { kartuKatalog } from "#lib/server/db";
import type { RequestHandler } from "./$types";

interface SitemapEntry {
  loc: string;
  changefreq: "daily" | "weekly" | "monthly";
  priority: string;
}

function escapeXml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

export const GET: RequestHandler = async () => {
  const entries: SitemapEntry[] = [
    { loc: `${SITE_ORIGIN}/`, changefreq: "weekly", priority: "1.0" },
    { loc: `${SITE_ORIGIN}/katalog`, changefreq: "daily", priority: "0.9" },
    { loc: `${SITE_ORIGIN}/info`, changefreq: "monthly", priority: "0.7" },
    { loc: `${SITE_ORIGIN}/privasi`, changefreq: "monthly", priority: "0.3" },
  ];

  try {
    const products = await kartuKatalog();
    for (const item of products) {
      if (!item.slug) continue;
      entries.push({
        loc: `${SITE_ORIGIN}/kurma/${encodeURIComponent(item.slug)}`,
        changefreq: "daily",
        priority: "0.8",
      });
    }
  } catch {
    // Tetap kembalikan halaman statis inti bila database sementara tidak terjangkau.
  }

  const body = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...entries.map(
      (entry) =>
        `  <url><loc>${escapeXml(entry.loc)}</loc><changefreq>${entry.changefreq}</changefreq><priority>${entry.priority}</priority></url>`,
    ),
    "</urlset>",
  ].join("\n");

  return new Response(body, {
    headers: {
      "content-type": "application/xml; charset=utf-8",
      "cache-control": "public, max-age=3600",
    },
  });
};
