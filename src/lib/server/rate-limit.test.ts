import { beforeEach, describe, expect, it } from "vitest";
import { kosongkanCatatanLaju, sudahPenuh, terlampaui } from "./rate-limit";

const batas = { maks: 3, jendelaMs: 1000 };
const t = (ms: number) => new Date(1_700_000_000_000 + ms);

describe("rate-limit: terlampaui", () => {
  beforeEach(() => kosongkanCatatanLaju());

  it("mengizinkan sampai batas, menolak sesudahnya", () => {
    expect(terlampaui("a", t(0), batas)).toBe(false);
    expect(terlampaui("a", t(1), batas)).toBe(false);
    expect(terlampaui("a", t(2), batas)).toBe(false);
    // Keempat: melewati maks=3.
    expect(terlampaui("a", t(3), batas)).toBe(true);
  });

  it("kunci berbeda tidak saling mempengaruhi", () => {
    expect(terlampaui("ip-1", t(0), batas)).toBe(false);
    expect(terlampaui("ip-1", t(1), batas)).toBe(false);
    // ip-2 masih punya jatah penuh walau ip-1 sudah terpakai.
    expect(terlampaui("ip-2", t(2), batas)).toBe(false);
  });

  it("jendela waktu berlalu -> jatah pulih", () => {
    terlampaui("b", t(0), batas);
    terlampaui("b", t(1), batas);
    terlampaui("b", t(2), batas);
    expect(terlampaui("b", t(3), batas)).toBe(true);
    // Semua kejadian lama sudah di luar jendela 1000 ms.
    expect(terlampaui("b", t(2000), batas)).toBe(false);
  });

  it("penyerang yang terus mengulang TIDAK pernah pulih", () => {
    // Sifat yang diklaim: penolakan ikut dicatat, sehingga penyerang tidak
    // bisa "menunggu satu slot kosong" lalu lolos lagi.
    //
    // Catatan proses: percobaan pertama saya untuk menguji ini GAGAL TOTAL
    // karena mutasi yang saya pakai ternyata setara semantik dengan kode asli
    // (keduanya mencatat satu waktu per panggilan) — tidak ada tes yang bisa
    // membedakannya. Mutasi yang benar-benar berbeda adalah yang tidak
    // mencatat penolakan; hanya itu yang membedakan perilaku.
    //
    // Dengan penolakan dicatat: pemanggil yang mengetuk tiap 100 ms membuat
    // jendela terus bergeser dan tidak pernah pulih. Untuk pembeli sungguhan
    // ini tidak kejam, karena mereka tidak mengirim permintaan tiap 100 ms —
    // dan batasnya pun 10 percobaan per 10 menit.
    for (let i = 0; i < 3; i++) expect(terlampaui("c", t(i * 100), batas)).toBe(false);
    for (let i = 3; i < 20; i++) {
      expect(terlampaui("c", t(i * 100), batas), `ketukan ke-${i}`).toBe(true);
    }
  });
});

describe("rate-limit: sudahPenuh", () => {
  beforeEach(() => kosongkanCatatanLaju());

  it("tidak mencatat kejadian baru", () => {
    expect(sudahPenuh("d", t(0), batas)).toBe(false);
    // Enam pemeriksaan berturut-turut tanpa satu pun pencatatan: tetap false.
    for (let i = 0; i < 6; i++) expect(sudahPenuh("d", t(i), batas)).toBe(false);
  });

  it("menjadi true setelah batas tercapai lewat terlampaui", () => {
    terlampaui("e", t(0), batas);
    terlampaui("e", t(1), batas);
    expect(sudahPenuh("e", t(2), batas)).toBe(false);
    terlampaui("e", t(2), batas);
    expect(sudahPenuh("e", t(3), batas)).toBe(true);
  });
});
