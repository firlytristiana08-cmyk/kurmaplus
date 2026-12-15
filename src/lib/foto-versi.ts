// Penanda versi (?v=) pada URL foto untuk melewati cache immutable dan service worker saat foto diganti.
import type { PhotoTiers } from "./photos";

/** Parameter versi di URL foto. */
export const FOTO_VERSI_PARAM = "v";

/** Naikkan satu tingkat saat isi foto berubah. Naik monoton, tidak diacak. */
export function versiBerikutnya(versiSekarang: number | null | undefined): number {
  const sekarang = Number(versiSekarang ?? 0);
  return (Number.isFinite(sekarang) && sekarang > 0 ? Math.floor(sekarang) : 0) + 1;
}

/**
 * Apakah isi foto benar-benar berubah?
 *
 * Dipakai agar versi hanya naik saat perlu. Kalau admin menekan "Simpan" tanpa
 * mengubah foto, versi tidak naik — URL tetap, cache tetap terpakai.
 */
export function isiBerubah(
  lama: { data: string; data_sm: string | null; data_md: string | null },
  baru: PhotoTiers,
): boolean {
  return (
    lama.data !== baru.lg || (lama.data_sm ?? "") !== baru.sm || (lama.data_md ?? "") !== baru.md
  );
}

/**
 * Tempelkan parameter versi ke sebuah URL foto.
 *
 * Aman untuk URL yang sudah punya query (`?w=600`) maupun yang belum.
 * Versi kosong/0 tidak ditempelkan supaya URL lama tetap valid.
 */
export function denganVersi(url: string, versi: number | null | undefined): string {
  const v = Number(versi ?? 0);
  if (!Number.isFinite(v) || v <= 0) return url;
  const pemisah = url.includes("?") ? "&" : "?";
  return `${url}${pemisah}${FOTO_VERSI_PARAM}=${Math.floor(v)}`;
}
