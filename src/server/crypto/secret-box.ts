// Secrets we must send on later (an SMS provider's API key) are stored encrypted, never in
// plain text: AES-256-GCM, a fresh random IV for every value, so the same key encrypts to
// different text each time and any change to the stored text is detected.
//   key       SECRET_BOX_KEY in .env: 32 random bytes as base64
//             (make one: node -e "console.log(require('crypto').randomBytes(32).toString('base64'))")
//   stored    "v1:" + base64(iv 12 bytes | tag 16 bytes | ciphertext)
// Changing SECRET_BOX_KEY makes stored secrets unreadable: they have to be typed in again.
import "server-only";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

export class SecretBoxError extends Error {}

function keyFrom(raw: string | undefined): Buffer {
  const key = Buffer.from(raw ?? "", "base64");
  if (key.length !== 32) throw new SecretBoxError("SECRET_BOX_KEY must be 32 bytes as base64");
  return key;
}

export function seal(plain: string, rawKey = process.env.SECRET_BOX_KEY): string {
  const key = keyFrom(rawKey);
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const data = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return `v1:${Buffer.concat([iv, cipher.getAuthTag(), data]).toString("base64")}`;
}

export function open(sealed: string, rawKey = process.env.SECRET_BOX_KEY): string {
  const key = keyFrom(rawKey);
  if (!sealed.startsWith("v1:")) throw new SecretBoxError("unknown format");
  const buf = Buffer.from(sealed.slice(3), "base64");
  if (buf.length < 29) throw new SecretBoxError("too short");
  const decipher = createDecipheriv("aes-256-gcm", key, buf.subarray(0, 12));
  decipher.setAuthTag(buf.subarray(12, 28));
  try {
    return Buffer.concat([decipher.update(buf.subarray(28)), decipher.final()]).toString("utf8");
  } catch {
    throw new SecretBoxError("wrong key, or the stored value was changed");
  }
}

/** "abcd…wxyz" → "wxyz", to show which key is saved without showing the key. */
export const lastFour = (secret: string) => secret.trim().slice(-4);
