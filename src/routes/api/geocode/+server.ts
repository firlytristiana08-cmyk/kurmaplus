import { json } from "@sveltejs/kit";
import { reverseGeocodeNominatim } from "#lib/server/geocode";
import type { RequestHandler } from "./$types";

export const GET: RequestHandler = async ({ url }) => {
  const lat = Number(url.searchParams.get("lat"));
  const lng = Number(url.searchParams.get("lng"));
  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    lat < -11 ||
    lat > 6 ||
    lng < 95 ||
    lng > 141
  ) {
    return json({ address: "", city: "" }, { status: 400 });
  }
  const result = await reverseGeocodeNominatim(lat, lng);
  return json(result, {
    headers: {
      "Cache-Control": "private, max-age=300",
    },
  });
};
