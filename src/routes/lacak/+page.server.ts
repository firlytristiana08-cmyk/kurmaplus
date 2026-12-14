import { type Actions, fail, redirect } from "@sveltejs/kit";
import { getOrderByCode } from "#lib/server/db";

export const actions: Actions = {
  default: async ({ request }) => {
    const form = await request.formData();
    const code = String(form.get("code") ?? "")
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, "");

    if (!/^[A-Z2-9]{8}$/.test(code)) {
      return fail(400, {
        message: "Isi kode pesanan / No. invoice 8 karakter dengan benar.",
      });
    }

    const order = await getOrderByCode(code);
    if (!order) {
      return fail(404, {
        message: "Kode pesanan / No. invoice tidak ditemukan. Periksa kembali dari email Anda.",
      });
    }
    redirect(303, `/pesanan/${order.code}`);
  },
};
