import { fail } from "@sveltejs/kit";
import {
  adminCreateReseller,
  adminDeleteReseller,
  adminListResellers,
  adminToggleReseller,
} from "#lib/server/admin";
import { requireAdmin } from "#lib/server/admin-auth";
import type { Actions, PageServerLoad } from "./$types";

export const load: PageServerLoad = async ({ cookies }) => {
  await requireAdmin(cookies);
  return {
    resellers: await adminListResellers(),
  };
};

export const actions: Actions = {
  tambah: async ({ cookies, request }) => {
    const session = await requireAdmin(cookies);
    const form = await request.formData();
    const result = await adminCreateReseller(
      {
        name: String(form.get("name") ?? ""),
        email: String(form.get("email") ?? ""),
        phone: String(form.get("phone") ?? ""),
        note: String(form.get("note") ?? ""),
      },
      session.email,
    );
    if (!result.ok) return fail(400, { message: result.error });
    return { saved: true };
  },
  toggle: async ({ cookies, request }) => {
    const session = await requireAdmin(cookies);
    const form = await request.formData();
    const id = Number(form.get("id") ?? "0");
    const active = String(form.get("active") ?? "0") === "1";
    const result = await adminToggleReseller(id, active, session.email);
    if (!result.ok) return fail(400, { message: result.error });
    return { saved: true };
  },
  hapus: async ({ cookies, request }) => {
    const session = await requireAdmin(cookies);
    const form = await request.formData();
    const id = Number(form.get("id") ?? "0");
    const result = await adminDeleteReseller(id, session.email);
    if (!result.ok) return fail(400, { message: result.error });
    return { saved: true };
  },
};
