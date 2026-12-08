import { describe, expect, it } from "vitest";
import {
  codDeliveryDates,
  deliveryDatesForCourier,
  expiresAt,
  isDeliverableDate,
  upcomingDeliveryDates,
} from "./schedule";

const base = {
  cutoffWeekday: 4,
  cutoffTime: "23:59",
  dailyCapacity: 2,
  booked: {},
};

// Zona waktu diuji langsung: input UTC, hasil tanggal Asia/Jakarta.
describe("schedule (BR-01..BR-04)", () => {
  it("sebelum batas Kamis 23.59 WIB → mulai akhir pekan ini (4 minggu ke depan)", () => {
    // Rabu 11 November 2026 17.00 WIB
    const now = new Date("2026-11-11T10:00:00Z");
    const options = upcomingDeliveryDates(now, base);
    expect(options).toHaveLength(8);
    expect(options.map((o) => o.date)).toEqual([
      "2026-11-14",
      "2026-11-15",
      "2026-11-21",
      "2026-11-22",
      "2026-11-28",
      "2026-11-29",
      "2026-12-05",
      "2026-12-06",
    ]);
    expect(options.slice(0, 2).map((o) => o.weekdayName)).toEqual(["Sabtu", "Minggu"]);
  });

  it("setelah batas → mulai akhir pekan berikutnya (4 minggu ke depan)", () => {
    // Jumat 13 November 2026 09.00 WIB
    const now = new Date("2026-11-13T02:00:00Z");
    const options = upcomingDeliveryDates(now, base);
    expect(options).toHaveLength(8);
    expect(options.map((o) => o.date)).toEqual([
      "2026-11-21",
      "2026-11-22",
      "2026-11-28",
      "2026-11-29",
      "2026-12-05",
      "2026-12-06",
      "2026-12-12",
      "2026-12-13",
    ]);
  });

  it("pesan di hari Minggu masuk akhir pekan berikutnya", () => {
    // Minggu 15 November 2026 12.00 WIB
    const now = new Date("2026-11-15T05:00:00Z");
    const options = upcomingDeliveryDates(now, base);
    expect(options[0]?.date).toBe("2026-11-21");
    expect(options[1]?.date).toBe("2026-11-22");
    expect(options).toHaveLength(8);
  });

  it("COD bebas pilih tanggal mulai H+1 s.d. 28 hari dan tetap dibatasi kapasitas", () => {
    // Rabu 11 November 2026 17.00 WIB → H+1 = 2026-11-12 (Kamis) .. 2026-12-09 (Rabu)
    const now = new Date("2026-11-11T10:00:00Z");
    const options = codDeliveryDates(now, {
      dailyCapacity: 20,
      booked: { "2026-11-12": 20, "2026-11-13": 19 },
    });
    expect(options).toHaveLength(28);
    expect(options[0]).toEqual({ date: "2026-11-12", weekdayName: "Kamis", isFull: true });
    expect(options[1]).toEqual({ date: "2026-11-13", weekdayName: "Jumat", isFull: false });
    expect(options[27]?.date).toBe("2026-12-09");
    expect(isDeliverableDate("2026-11-11", options)).toBe(false); // hari H tidak boleh
    expect(isDeliverableDate("2026-11-12", options)).toBe(false); // penuh (20/20)
    expect(isDeliverableDate("2026-11-13", options)).toBe(true); // masih sisa 1
  });

  it("tanggal yang sudah penuh atau libur tidak bisa dipilih per kurir", () => {
    const now = new Date("2026-11-11T10:00:00Z");
    const grabOptions = deliveryDatesForCourier(
      now,
      "Grab",
      { ...base, booked: { "2026-11-14": 2 } },
      ["2026-11-21"],
    );
    expect(grabOptions.find((o) => o.date === "2026-11-14")?.isFull).toBe(true);
    expect(isDeliverableDate("2026-11-14", grabOptions)).toBe(false);
    expect(isDeliverableDate("2026-11-15", grabOptions)).toBe(true);
    expect(isDeliverableDate("2026-11-21", grabOptions)).toBe(false); // libur
    expect(isDeliverableDate("2026-11-16", grabOptions)).toBe(false); // Senin

    const codOptions = deliveryDatesForCourier(now, "COD", base, ["2026-11-16"]);
    expect(isDeliverableDate("2026-11-16", codOptions)).toBe(false); // libur
    expect(isDeliverableDate("2026-11-17", codOptions)).toBe(true); // Selasa COD sah
  });

  it("batas waktu bayar dihitung dari waktu pesanan dibuat", () => {
    const now = new Date("2026-11-11T10:00:00Z");
    expect(expiresAt(now, 60).toISOString()).toBe("2026-11-11T11:00:00.000Z");
    expect(() => expiresAt(now, 0)).toThrow();
  });
});
