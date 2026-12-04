// @vitest-environment node
// The browser half of the ID encryption must round-trip with the HR private key
// (the server-side twin is jawafdehi-api scripts/decrypt_volunteer_id.py).
import { describe, expect, it } from "vitest";
import { encryptFile } from "@/components/volunteer-apply/api";

describe("volunteer ID encryption", () => {
  it("only the RSA private key can recover the file", async () => {
    const pair = await crypto.subtle.generateKey(
      { name: "RSA-OAEP", modulusLength: 3072, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
      false,
      ["encrypt", "decrypt"],
    );
    const plain = new TextEncoder().encode("%PDF-1.4 citizenship scan of सीता शर्मा");
    const { cipher, iv, wrappedKey } = await encryptFile(new Blob([plain]), pair.publicKey);

    expect(new Uint8Array(cipher)).not.toEqual(plain);
    const from64 = (s: string) => Uint8Array.from(atob(s), (ch) => ch.charCodeAt(0));
    const raw = await crypto.subtle.decrypt({ name: "RSA-OAEP" }, pair.privateKey, from64(wrappedKey));
    const aes = await crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["decrypt"]);
    const out = await crypto.subtle.decrypt({ name: "AES-GCM", iv: from64(iv) }, aes, cipher);
    expect(new Uint8Array(out)).toEqual(plain);
  });
});
