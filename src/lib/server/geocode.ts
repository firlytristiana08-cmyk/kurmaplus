import { JABODETABEK_CITIES, type ServiceCity } from "./geo";

export interface NominatimAddress {
  road?: string;
  pedestrian?: string;
  footway?: string;
  residential?: string;
  house_number?: string;
  neighbourhood?: string;
  hamlet?: string;
  village?: string;
  suburb?: string;
  city_district?: string;
  district?: string;
  subdistrict?: string;
  city?: string;
  town?: string;
  municipality?: string;
  county?: string;
  state_district?: string;
  state?: string;
  postcode?: string;
}

export interface NominatimResponse {
  display_name?: string;
  address?: NominatimAddress;
}

export interface GeocodeResult {
  address: string;
  city: ServiceCity | "";
}

const MAX_ADDRESS_LEN = 200;

function trimToMax(text: string, max = MAX_ADDRESS_LEN): string {
  const clean = text.trim();
  if (clean.length <= max) return clean;
  const sliced = clean.slice(0, max);
  const lastComma = sliced.lastIndexOf(",");
  if (lastComma >= 80) {
    return sliced.slice(0, lastComma).trim();
  }
  return sliced.trim();
}

export function matchJabodetabekCity(addr?: NominatimAddress): ServiceCity | "" {
  if (!addr) return "";
  const candidates = [
    addr.city,
    addr.municipality,
    addr.town,
    addr.county,
    addr.state_district,
    addr.city_district,
  ]
    .filter((v): v is string => Boolean(v?.trim()))
    .map((v) => v.toLowerCase());

  const joined = candidates.join(" | ");
  if (!joined) return "";

  // Cocokkan urutan spesifik terlebih dahulu (Tangerang Selatan sebelum Tangerang, Jakarta * spesifik).
  const rules: [RegExp, ServiceCity][] = [
    [/jakarta pusat/, "Kota Jakarta Pusat"],
    [/jakarta selatan/, "Kota Jakarta Selatan"],
    [/jakarta barat/, "Kota Jakarta Barat"],
    [/jakarta timur/, "Kota Jakarta Timur"],
    [/jakarta utara/, "Kota Jakarta Utara"],
    [/depok/, "Kota Depok"],
    [/tangerang selatan/, "Kota Tangerang Selatan"],
    [/kabupaten tangerang|kab\.?\s*tangerang/, "Kabupaten Tangerang"],
    [/kota tangerang/, "Kota Tangerang"],
    [/kabupaten bekasi|kab\.?\s*bekasi/, "Kabupaten Bekasi"],
    [/kota bekasi/, "Kota Bekasi"],
    [/kabupaten bogor|kab\.?\s*bogor/, "Kabupaten Bogor"],
    [/kota bogor/, "Kota Bogor"],
  ];

  for (const [pattern, city] of rules) {
    if (pattern.test(joined)) {
      return city;
    }
  }

  // Fallback untuk nama tanpa prefiks Kota/Kabupaten dari Nominatim.
  const countyText = (addr.county ?? "").toLowerCase();
  const cityText = (addr.city ?? addr.town ?? addr.municipality ?? "").toLowerCase();
  if (cityText.includes("tangerang")) return "Kota Tangerang";
  if (countyText.includes("tangerang")) return "Kabupaten Tangerang";
  if (cityText.includes("bekasi")) return "Kota Bekasi";
  if (countyText.includes("bekasi")) return "Kabupaten Bekasi";
  if (cityText.includes("bogor")) return "Kota Bogor";
  if (countyText.includes("bogor")) return "Kabupaten Bogor";

  // Pastikan hanya nilai dari JABODETABEK_CITIES yang keluar.
  const exact = JABODETABEK_CITIES.find((c) => joined.includes(c.toLowerCase()));
  return exact ?? "";
}

export function formatIndonesianAddress(payload: NominatimResponse): string {
  const addr = payload.address;
  if (!addr) {
    return payload.display_name ? trimToMax(payload.display_name) : "";
  }

  const streetBase = addr.road ?? addr.pedestrian ?? addr.residential ?? addr.footway ?? "";
  const houseNo = addr.house_number?.trim() ?? "";
  const houseText = houseNo ? (/^no\.?\s*/i.test(houseNo) ? houseNo : `No. ${houseNo}`) : "";
  const street = streetBase && houseText ? `${streetBase} ${houseText}` : streetBase;
  const area = addr.neighbourhood ?? addr.hamlet ?? addr.village ?? addr.suburb ?? "";
  const district = addr.city_district ?? addr.district ?? addr.subdistrict ?? "";
  const city = addr.city ?? addr.municipality ?? addr.town ?? addr.county ?? "";
  const postcode = addr.postcode ?? "";

  const seen = new Set<string>();
  const parts: string[] = [];
  for (const raw of [street, area, district, city, postcode]) {
    const clean = raw.trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    parts.push(clean);
  }

  if (parts.length > 0) {
    return trimToMax(parts.join(", "));
  }
  return payload.display_name ? trimToMax(payload.display_name) : "";
}

export interface PhotonProperties {
  name?: string;
  street?: string;
  housenumber?: string;
  locality?: string;
  district?: string;
  city?: string;
  county?: string;
  postcode?: string;
}

interface PhotonResponse {
  features?: { properties?: PhotonProperties }[];
}

export function formatPhotonAddress(props?: PhotonProperties): string {
  if (!props) return "";
  const streetBase = props.street ?? props.name ?? "";
  const street =
    streetBase && props.housenumber ? `${streetBase} No. ${props.housenumber}` : streetBase;
  const seen = new Set<string>();
  const parts: string[] = [];
  for (const raw of [
    street,
    props.locality ?? "",
    props.district ?? "",
    props.city ?? props.county ?? "",
    props.postcode ?? "",
  ]) {
    const clean = raw.trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    parts.push(clean);
  }
  return parts.length > 0 ? trimToMax(parts.join(", ")) : "";
}

async function reverseGeocodePhoton(
  lat: number,
  lng: number,
  fetchFn: typeof fetch = fetch,
): Promise<GeocodeResult> {
  const url = new URL("https://photon.komoot.io/reverse");
  url.searchParams.set("lat", lat.toFixed(6));
  url.searchParams.set("lon", lng.toFixed(6));

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4000);
  try {
    const res = await fetchFn(url.toString(), {
      headers: { Accept: "application/json" },
      signal: controller.signal,
    });
    if (!res.ok) return { address: "", city: "" };
    const payload = (await res.json()) as PhotonResponse;
    const props = payload.features?.[0]?.properties;
    return {
      address: formatPhotonAddress(props),
      city: matchJabodetabekCity({
        city: props?.city,
        county: props?.county,
        city_district: props?.district,
      }),
    };
  } catch {
    return { address: "", city: "" };
  } finally {
    clearTimeout(timer);
  }
}

export async function reverseGeocodeNominatim(
  lat: number,
  lng: number,
  fetchFn: typeof fetch = fetch,
): Promise<GeocodeResult> {
  const url = new URL("https://nominatim.openstreetmap.org/reverse");
  url.searchParams.set("format", "jsonv2");
  url.searchParams.set("lat", lat.toFixed(6));
  url.searchParams.set("lon", lng.toFixed(6));
  url.searchParams.set("accept-language", "id");
  url.searchParams.set("addressdetails", "1");

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4000);
  try {
    const res = await fetchFn(url.toString(), {
      headers: {
        "User-Agent": "kurmaplus-portal/1.0 (https://kurmaplus.com)",
        Accept: "application/json",
      },
      signal: controller.signal,
    });
    if (res.ok) {
      const payload = (await res.json()) as NominatimResponse;
      const address = formatIndonesianAddress(payload);
      if (address) {
        return {
          address,
          city: matchJabodetabekCity(payload.address),
        };
      }
    }
  } catch {
    /* lanjut ke cadangan Photon */
  } finally {
    clearTimeout(timer);
  }
  return reverseGeocodePhoton(lat, lng, fetchFn);
}
