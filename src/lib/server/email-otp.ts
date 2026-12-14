// Pengiriman dan verifikasi OTP lewat Email menggunakan Resend HTTP API
// dengan pengirim resmi KURMAPLUS <admin@kurmaplus.com>.

const RESEND_ENDPOINT = "https://api.resend.com/emails";
const DEFAULT_FROM = "KURMAPLUS <admin@kurmaplus.com>";
const DEFAULT_REPLY_TO = "admin@kurmaplus.com";
const SEND_TIMEOUT_MS = 8000;

export const EMAIL_SESSION_COOKIE = "kurma_email_session";
export const EMAIL_OTP_CHALLENGE_COOKIE = "kurma_email_otp_challenge";
export const EMAIL_SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 30;
export const EMAIL_OTP_CHALLENGE_MAX_AGE_SECONDS = 60 * 10;

export interface EmailOtpChallengePayload {
  email: string;
  otpHash: string;
  exp: number;
}

export interface EmailSessionPayload {
  email: string;
  exp: number;
}

export function normalizeEmail(raw: string): string | null {
  const email = raw.trim().toLowerCase();
  if (!email || email.length > 100) return null;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;
  return email;
}

export function resendApiKey(env: NodeJS.ProcessEnv = process.env): string {
  return env.RESEND_API_KEY?.trim() ?? "";
}

export function otpSigningSecret(env: NodeJS.ProcessEnv = process.env): string {
  return (
    env.OTP_SESSION_SECRET?.trim() ||
    env.RESEND_API_KEY?.trim() ||
    env.DOKU_SECRET_KEY?.trim() ||
    "kurmaplus-local-dev-otp-secret"
  );
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function fromBase64Url(str: string): Uint8Array | null {
  try {
    const padded = str.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((str.length + 3) % 4);
    const binary = atob(padded);
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      out[i] = binary.charCodeAt(i);
    }
    return out;
  } catch {
    return null;
  }
}

async function importHmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
}

export async function signToken(payload: object, secret: string): Promise<string> {
  const data = toBase64Url(new TextEncoder().encode(JSON.stringify(payload)));
  const key = await importHmacKey(secret);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(data)));
  return `${data}.${toBase64Url(sig)}`;
}

export async function verifyToken<T extends { exp: number }>(
  token: string | undefined,
  secret: string,
  nowMs = Date.now(),
): Promise<T | null> {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [data, sigStr] = parts;
  if (!data || !sigStr) return null;
  const sigBytes = fromBase64Url(sigStr);
  if (!sigBytes) return null;
  const key = await importHmacKey(secret);
  const valid = await crypto.subtle.verify(
    "HMAC",
    key,
    sigBytes as BufferSource,
    new TextEncoder().encode(data),
  );
  if (!valid) return null;
  const rawJson = fromBase64Url(data);
  if (!rawJson) return null;
  try {
    const parsed = JSON.parse(new TextDecoder().decode(rawJson)) as T;
    if (typeof parsed.exp !== "number" || parsed.exp <= nowMs) return null;
    return parsed;
  } catch {
    return null;
  }
}

export async function hashEmailOtp(otp: string, email: string, secret: string): Promise<string> {
  const key = await importHmacKey(secret);
  const sig = new Uint8Array(
    await crypto.subtle.sign(
      "HMAC",
      key,
      new TextEncoder().encode(`${email.toLowerCase()}:${otp}`),
    ),
  );
  return toBase64Url(sig);
}

export function generateOtpCode(): string {
  const arr = new Uint32Array(1);
  crypto.getRandomValues(arr);
  return String(100_000 + ((arr[0] ?? 0) % 900_000));
}

export function buildOtpEmail(otp: string): { subject: string; html: string; text: string } {
  const subject = `[KURMAPLUS] Kode Verifikasi OTP Anda: ${otp}`;
  const text = [
    "Halo,",
    "",
    `Kode verifikasi (OTP) KURMAPLUS Anda adalah: ${otp}`,
    "",
    "Kode ini berlaku selama 10 menit. Jangan bagikan kode ini kepada siapa pun.",
    "Jika Anda tidak merasa meminta kode ini, abaikan email ini.",
    "",
    "Salam hangat,",
    "KURMAPLUS",
  ].join("\n");

  const html = `<!doctype html>
<html lang="id">
<head><meta charset="utf-8" /><title>${subject}</title></head>
<body style="margin:0;padding:0;background:#f7f1e6;color:#2c2219;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f7f1e6;padding:24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:480px;background:#fffaf2;border:1px solid #e4d8c5;border-radius:14px;overflow:hidden;">
          <tr>
            <td style="padding:20px 24px;background:#4a5a2b;color:#fffaf2;">
              <div style="font-size:12px;letter-spacing:0.08em;text-transform:uppercase;opacity:0.9;">KURMAPLUS</div>
              <div style="font-size:20px;font-weight:700;margin-top:4px;">Kode Verifikasi Email</div>
            </td>
          </tr>
          <tr>
            <td style="padding:24px;">
              <p style="margin:0 0 14px;font-size:15px;line-height:1.5;">
                Masukkan kode OTP berikut di halaman checkout KURMAPLUS untuk memverifikasi email Anda:
              </p>
              <div style="margin:0 0 18px;padding:16px;background:#f3eadc;border:1px dashed #c8b698;border-radius:10px;text-align:center;">
                <span style="font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:30px;font-weight:800;letter-spacing:0.25em;color:#2c2219;">${otp}</span>
              </div>
              <p style="margin:0 0 8px;font-size:13px;color:#6b5c4c;line-height:1.5;">
                Kode ini berlaku selama <strong>10 menit</strong>. Demi keamanan, jangan bagikan kode ini kepada siapa pun.
              </p>
              <p style="margin:0;font-size:12px;color:#8a7a68;">
                Abaikan email ini jika Anda tidak merasa melakukan permintaan verifikasi.
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  return { subject, html, text };
}

export async function sendEmailOtp(
  email: string,
  otp: string,
  options: {
    apiKey?: string;
    from?: string;
    replyTo?: string;
    fetchFn?: typeof fetch;
  } = {},
): Promise<{ sent: boolean; error?: string }> {
  const apiKey = options.apiKey ?? resendApiKey();
  if (!apiKey) {
    return { sent: false, error: "RESEND_API_KEY belum diatur." };
  }
  const { subject, html, text } = buildOtpEmail(otp);
  const fetchFn = options.fetchFn ?? fetch;
  const from = (options.from ?? process.env.EMAIL_FROM ?? DEFAULT_FROM).trim();
  const replyTo = options.replyTo ?? process.env.RESEND_REPLY_TO?.trim() ?? DEFAULT_REPLY_TO;
  const res = await fetchFn(RESEND_ENDPOINT, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from,
      to: [email],
      reply_to: replyTo,
      subject,
      html,
      text,
    }),
    signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    return { sent: false, error: detail || `Resend menolak pengiriman (${res.status}).` };
  }
  return { sent: true };
}
