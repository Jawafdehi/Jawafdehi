// Volunteer application API (jawafdehi-api `volunteers` app, /api/volunteers/).
// ID documents are encrypted here, in the browser, before upload: a fresh
// AES-256-GCM key per file, wrapped with the HR RSA-OAEP (SHA-256) public key.
// The server never sees a document in the clear and cannot decrypt one.
import { isAxiosError } from "axios";
import { http } from "@/services/http";

const BASE = "/api/volunteers";

export class VolunteerApiError extends Error {
  constructor(public readonly key: string) {
    super(key);
  }
}

function rethrow(e: unknown): never {
  if (isAxiosError(e)) {
    const key = (e.response?.data as { error?: string } | undefined)?.error;
    if (key) throw new VolunteerApiError(key);
    if (e.response?.status === 429) throw new VolunteerApiError("too_many");
  }
  throw new VolunteerApiError("network");
}

export async function sendEmailCode(email: string, locale: string): Promise<{ devCode?: string }> {
  try {
    return (await http.post(`${BASE}/email-code/`, { email, locale })).data;
  } catch (e) {
    rethrow(e);
  }
}

export async function verifyEmailCode(email: string, code: string): Promise<{ token: string }> {
  try {
    return (await http.post(`${BASE}/email-code/verify/`, { email, code })).data;
  } catch (e) {
    rethrow(e);
  }
}

type KeyConfig = { keyId: string; key: CryptoKey };
let keyConfig: Promise<KeyConfig> | null = null;

const b64 = (buf: ArrayBuffer | Uint8Array) => {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
};

function hrKey(): Promise<KeyConfig> {
  keyConfig ??= (async () => {
    const { data } = await http.get<{ keyId: string; publicKey: string }>(`${BASE}/config/`);
    const der = Uint8Array.from(atob(data.publicKey), (ch) => ch.charCodeAt(0));
    const key = await crypto.subtle.importKey("spki", der, { name: "RSA-OAEP", hash: "SHA-256" }, false, [
      "encrypt",
    ]);
    return { keyId: data.keyId, key };
  })().catch((e) => {
    keyConfig = null;
    throw e;
  });
  return keyConfig;
}

export async function encryptFile(file: Blob, publicKey: CryptoKey) {
  const aes = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, true, ["encrypt"]);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, aes, await file.arrayBuffer());
  const raw = await crypto.subtle.exportKey("raw", aes);
  const wrapped = await crypto.subtle.encrypt({ name: "RSA-OAEP" }, publicKey, raw);
  return { cipher, iv: b64(iv), wrappedKey: b64(wrapped) };
}

export type UploadReceipt = { id: string; name: string; size: number; type: string };

export async function uploadIdDocument(file: File, side: "front" | "back", token: string): Promise<UploadReceipt> {
  try {
    const { keyId, key } = await hrKey();
    const { cipher, iv, wrappedKey } = await encryptFile(file, key);
    const body = new FormData();
    body.append("token", token);
    body.append("side", side);
    body.append("keyId", keyId);
    body.append("wrappedKey", wrappedKey);
    body.append("iv", iv);
    body.append("contentType", file.type);
    body.append("file", new Blob([cipher], { type: "application/octet-stream" }), "id.bin");
    const { data } = await http.post<{ id: string }>(`${BASE}/documents/`, body, { timeout: 60000 });
    return { id: data.id, name: file.name, size: file.size, type: file.type };
  } catch (e) {
    rethrow(e);
  }
}

export async function submitApplication(payload: Record<string, unknown>): Promise<{ reference: string }> {
  try {
    return (await http.post(`${BASE}/applications/`, payload, { timeout: 30000 })).data;
  } catch (e) {
    rethrow(e);
  }
}
