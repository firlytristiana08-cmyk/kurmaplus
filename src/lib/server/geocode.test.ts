import { describe, expect, it } from "vitest";
import {
  formatIndonesianAddress,
  formatPhotonAddress,
  matchJabodetabekCity,
  reverseGeocodeNominatim,
} from "./geocode";

describe("geocode (reverse geocoding alamat Indonesia)", () => {
  it("memformat alamat Indonesia secara rapi dan bebas duplikat", () => {
    const formatted = formatIndonesianAddress({
      address: {
        road: "Jl. Abdulrahman",
        house_number: "186",
        village: "Cibubur",
        city_district: "Ciracas",
        city: "Jakarta Timur",
        postcode: "13720",
      },
    });
    expect(formatted).toBe("Jl. Abdulrahman No. 186, Cibubur, Ciracas, Jakarta Timur, 13720");
  });

  it("membatasi panjang alamat maksimal 200 karakter sesuai skema checkout", () => {
    const longRoad = "Jalan Perumahan Sangat Panjang Sekali ".repeat(6);
    const formatted = formatIndonesianAddress({
      address: {
        road: longRoad,
        village: "Cibubur",
        city: "Jakarta Timur",
      },
    });
    expect(formatted.length).toBeLessThanOrEqual(200);
  });

  it("mencocokkan kota/kabupaten Jabodetabek dengan tepat", () => {
    expect(matchJabodetabekCity({ city: "Jakarta Timur" })).toBe("Kota Jakarta Timur");
    expect(matchJabodetabekCity({ city: "Kota Tangerang Selatan" })).toBe("Kota Tangerang Selatan");
    expect(matchJabodetabekCity({ county: "Kabupaten Bogor" })).toBe("Kabupaten Bogor");
    expect(matchJabodetabekCity({ city: "Kota Depok" })).toBe("Kota Depok");
    expect(matchJabodetabekCity({ city: "Bandung" })).toBe("");
  });

  it("memformat alamat Photon dan otomatis beralih ke Photon bila Nominatim gagal", async () => {
    expect(
      formatPhotonAddress({
        name: "Jalan Cibubur II",
        locality: "RW 04",
        district: "Ciracas",
        city: "Jakarta Timur",
        postcode: "16340",
      }),
    ).toBe("Jalan Cibubur II, RW 04, Ciracas, Jakarta Timur, 16340");

    const mockFetch = (async (url: string) => {
      if (url.includes("nominatim.openstreetmap.org")) {
        return new Response("blocked", { status: 429 });
      }
      return new Response(
        JSON.stringify({
          features: [
            {
              properties: {
                name: "Jalan Cibubur II",
                locality: "RW 04",
                district: "Ciracas",
                city: "Jakarta Timur",
                postcode: "16340",
              },
            },
          ],
        }),
        { status: 200 },
      );
    }) as typeof fetch;

    const result = await reverseGeocodeNominatim(-6.3489, 106.8752, mockFetch);
    expect(result.address).toBe("Jalan Cibubur II, RW 04, Ciracas, Jakarta Timur, 16340");
    expect(result.city).toBe("Kota Jakarta Timur");
  });
});
