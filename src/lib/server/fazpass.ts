import { ensureRuntimeEnv } from "./cf-env";

export const WA_SESSION_COOKIE = "kurma_wa_session";
export const OTP_CHALLENGE_COOKIE = "kurma_otp_challenge";
export const WA_SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 30;
export const OTP_CHALLENGE_MAX_AGE_SECONDS = 60 * 10;

export interface FazpassConfig {
  merchantKey: string;
  gatewayKey: string;
  baseUrl: string;
}

export interface OtpChallengePayload {
  phone: string;
  otpId: string;
  previewHash?: string;
  exp: number;
}

export interface WaSessionPayload {
  phone: string;
  exp: number;
}

export function loadFazpassConfig(env: NodeJS.ProcessEnv = process.env): FazpassConfig | null {
  ensureRuntimeEnv();
  const merchantKey = env.FAZPASS_MERCHANT_KEY?.trim() ?? "";
  const gatewayKey = env.FAZPASS_GATEWAY_KEY?.trim() ?? "";
  if (!merchantKey || !gatewayKey) return null;
  const baseUrl = (env.FAZPASS_BASE_URL?.trim() || "https://api.fazpass.com").replace(/\/+$/, "");
  return { merchantKey, gatewayKey, baseUrl };
}

export function otpSigningSecret(env: NodeJS.ProcessEnv = process.env): string {
  ensureRuntimeEnv();
  return (
    env.OTP_SESSION_SECRET?.trim() ||
    env.FAZPASS_MERCHANT_KEY?.trim() ||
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

export async function hashPreviewOtp(otp: string, phone: string, secret: string): Promise<string> {
  const key = await importHmacKey(secret);
  const sig = new Uint8Array(
    await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${phone}:${otp}`)),
  );
  return toBase64Url(sig);
}

export function generatePreviewOtpCode(): string {
  const arr = new Uint32Array(1);
  crypto.getRandomValues(arr);
  return String(100_000 + ((arr[0] ?? 0) % 900_000));
}

export async function requestFazpassOtp(
  config: FazpassConfig,
  phone: string,
  fetchFn: typeof fetch = fetch,
): Promise<{ otpId: string }> {
  const res = await fetchFn(`${config.baseUrl}/v1/otp/request`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${config.merchantKey}`,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({
      phone,
      gateway_key: config.gatewayKey,
    }),
    signal: AbortSignal.timeout(10_000),
  });
  const body = (await res.json().catch(() => null)) as {
    status?: boolean;
    message?: string;
    otp_id?: string;
    data?: { id?: string; otp_id?: string };
  } | null;
  const otpId = body?.data?.id ?? body?.data?.otp_id ?? body?.otp_id ?? "";
  if (!res.ok || body?.status === false || !otpId) {
    throw new Error(body?.message || `Gagal mengirim OTP Fazpass (${res.status})`);
  }
  return { otpId: String(otpId) };
}

export async function verifyFazpassOtp(
  config: FazpassConfig,
  otpId: string,
  otp: string,
  fetchFn: typeof fetch = fetch,
): Promise<{ valid: boolean; message?: string }> {
  const res = await fetchFn(`${config.baseUrl}/v1/otp/verify`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${config.merchantKey}`,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({
      otp_id: otpId,
      otp,
    }),
    signal: AbortSignal.timeout(10_000),
  });
  const body = (await res.json().catch(() => null)) as {
    status?: boolean;
    message?: string;
  } | null;
  if (!res.ok || body?.status === false) {
    return {
      valid: false,
      message: body?.message || "Kode OTP tidak cocok atau sudah kedaluwarsa.",
    };
  }
  return { valid: true };
}
