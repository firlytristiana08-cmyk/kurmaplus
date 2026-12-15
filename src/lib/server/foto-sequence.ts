// Sequence monotonik untuk product_photos.id agar URL foto pengganti tidak tertahan cache immutable.
// Fallback ke MAX(id)+1 jika tabel sequence belum ada agar tambah produk tidak gagal.

import type { Db } from "./db";

/** Naikkan sequence dan kembalikan id baru yang belum pernah dipakai. */
export function langkahSequence(nilaiSekarang: number, maksIdAda: number): number {
  const batas = Math.max(Number(nilaiSekarang) || 0, Number(maksIdAda) || 0);
  return batas + 1;
}

/** DDL sequence. Dijalankan hanya setelah kueri sequence terbukti gagal. */
const BUAT_SEQUENCE =
  "CREATE TABLE IF NOT EXISTS product_photo_seq (id INTEGER PRIMARY KEY, next_id INTEGER NOT NULL DEFAULT 0)";

/**
 * Ambil id foto berikutnya. Pemanggil WAJIB berada di dalam transaksi yang
 * sama dengan INSERT-nya, supaya dua penulisan bersamaan tidak mendapat id
 * yang sama.
 *
 * Tidak pernah melempar galat: kegagalan sequence diturunkan ke MAX(id)+1.
 */
export async function idFotoBerikutnya(tx: Db): Promise<number> {
  const maks = await tx.get<{ maks: number | null }>("SELECT MAX(id) AS maks FROM product_photos");
  const maksId = Number(maks?.maks ?? 0);

  const idDariSequence = await cobaSequence(tx, maksId);
  if (idDariSequence !== null) return idDariSequence;

  // Jalur cadangan: tabel sequence tidak ada dan juga tidak bisa dibuat.
  // Kembali ke perilaku lama; penambahan produk tidak boleh ikut gagal.
  return maksId + 1;
}

/** Kembalikan id dari sequence, atau null bila sequence tidak bisa dipakai. */
async function cobaSequence(tx: Db, maksId: number): Promise<number | null> {
  const baca = () =>
    tx.get<{ next_id: number }>("SELECT next_id FROM product_photo_seq WHERE id = 1");

  let seq: { next_id: number } | undefined;
  try {
    seq = await baca();
  } catch {
    // Tabel belum ada (mis. migrasi belum berjalan). Coba buat sendiri sekali,
    // supaya pemasangan baru tetap mendapat id yang hanya bergerak maju.
    try {
      await tx.run(BUAT_SEQUENCE);
      seq = await baca();
    } catch {
      return null;
    }
  }

  const id = langkahSequence(seq?.next_id ?? 0, maksId);
  try {
    if (seq) {
      await tx.run("UPDATE product_photo_seq SET next_id = ? WHERE id = 1", [id]);
    } else {
      await tx.run("INSERT INTO product_photo_seq (id, next_id) VALUES (1, ?)", [id]);
    }
  } catch {
    // Sequence ada tetapi tidak bisa ditulis (mis. hak akses). Id tetap
    // dikembalikan: id unik yang tidak tercatat lebih baik daripada gagal.
  }
  return id;
}
