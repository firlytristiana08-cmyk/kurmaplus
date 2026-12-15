export const SITE_ORIGIN = "https://kurmaplus.com";
export const SITE_NAME = "KURMAPLUS";
export const DEFAULT_OG_IMAGE = `${SITE_ORIGIN}/images/new-bg-desktop.webp`;

export function canonicalUrl(pathname: string): string {
  const clean = pathname.startsWith("/") ? pathname : `/${pathname}`;
  return `${SITE_ORIGIN}${clean}`;
}

export function safeJsonLd(data: unknown): string {
  return JSON.stringify(data).replaceAll("<", "\\u003c");
}

export function buildStoreJsonLd() {
  return {
    "@context": "https://schema.org",
    "@type": "Store",
    name: SITE_NAME,
    url: SITE_ORIGIN,
    logo: `${SITE_ORIGIN}/images/logo-kurma.png`,
    image: DEFAULT_OG_IMAGE,
    description:
      "Toko kurma premium pilihan (Sukari, Ajwa Madinah, Tunisia, Ruthob, dan lainnya). Pesan online mudah, kirim cepat Jabodetabek via COD, Grab, atau Gojek.",
    telephone: "+62-812-8735-0024",
    priceRange: "Rp45.000 - Rp750.000",
    address: {
      "@type": "PostalAddress",
      streetAddress: "Jl. Abdulrahman No.01 No.186, RT.3/RW.10, Cibubur, Kec. Ciracas",
      addressLocality: "Jakarta Timur",
      addressRegion: "DKI Jakarta",
      postalCode: "13720",
      addressCountry: "ID",
    },
  };
}

export function buildProductJsonLd(input: {
  name: string;
  slug: string;
  description: string;
  priceIdr: number;
  stock: number;
  imageUrl: string;
}) {
  return {
    "@context": "https://schema.org",
    "@type": "Product",
    name: input.name,
    description: input.description,
    image: [input.imageUrl],
    brand: {
      "@type": "Brand",
      name: SITE_NAME,
    },
    offers: {
      "@type": "Offer",
      url: canonicalUrl(`/kurma/${encodeURIComponent(input.slug)}`),
      priceCurrency: "IDR",
      price: input.priceIdr,
      availability:
        input.stock > 0 ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
      seller: {
        "@type": "Organization",
        name: SITE_NAME,
      },
    },
  };
}
