// AWS Signature Version 4 for S3 requests (T7.9), with Node's own crypto: no SDK.
// Every S3-compatible service (Cloudflare R2, Backblaze B2, DigitalOcean Spaces, Wasabi,
// MinIO, AWS) checks the same signature. Pure: the time comes in, nothing is sent.
// https://docs.aws.amazon.com/AmazonS3/latest/API/sig-v4-header-based-auth.html
import { createHash, createHmac } from "node:crypto";

export type S3Credentials = { accessKeyId: string; secretAccessKey: string; region: string };

/** SHA-256 of an empty body: GET, HEAD and DELETE send none. */
export const EMPTY_SHA256 = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";

export const sha256Hex = (data: string | Uint8Array) => createHash("sha256").update(data).digest("hex");
const hmac = (key: string | Buffer, data: string) => createHmac("sha256", key).update(data).digest();

/** 2026-11-17T10:38:43.176Z → "20261117T103843Z". */
export const amzDate = (now: Date) => now.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");

/** One path segment as S3 wants it: RFC 3986, everything but A-Z a-z 0-9 - _ . ~ encoded. */
export const encodeSegment = (s: string) =>
  encodeURIComponent(s).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

/**
 * The headers to add to a request so S3 accepts it: x-amz-date, x-amz-content-sha256 and
 * Authorization. `headers` are the other headers to sign (lowercase names), beside `host`.
 * `url` must already have its path encoded (encodeSegment per segment); S3 doesn't encode it twice.
 */
export function signS3(input: {
  method: string;
  url: URL;
  payloadHash: string;
  now: Date;
  creds: S3Credentials;
  headers?: Record<string, string>;
}): Record<string, string> {
  const { method, url, payloadHash, now, creds } = input;
  const date = amzDate(now);
  const day = date.slice(0, 8);
  const scope = `${day}/${creds.region}/s3/aws4_request`;

  const toSign: Record<string, string> = {
    ...Object.fromEntries(Object.entries(input.headers ?? {}).map(([k, v]) => [k.toLowerCase(), v.trim().replace(/\s+/g, " ")])),
    host: url.host,
    "x-amz-content-sha256": payloadHash,
    "x-amz-date": date,
  };
  const names = Object.keys(toSign).sort();
  const signedHeaders = names.join(";");
  const query = [...url.searchParams.entries()]
    .map(([k, v]) => [encodeSegment(k), encodeSegment(v)])
    .sort(([a, x], [b, y]) => (a === b ? (x < y ? -1 : 1) : a < b ? -1 : 1))
    .map(([k, v]) => `${k}=${v}`)
    .join("&");

  const canonical = [
    method,
    url.pathname || "/",
    query,
    names.map((n) => `${n}:${toSign[n]}\n`).join(""),
    signedHeaders,
    payloadHash,
  ].join("\n");
  const stringToSign = ["AWS4-HMAC-SHA256", date, scope, sha256Hex(canonical)].join("\n");

  const key = hmac(hmac(hmac(hmac(`AWS4${creds.secretAccessKey}`, day), creds.region), "s3"), "aws4_request");
  const signature = createHmac("sha256", key).update(stringToSign).digest("hex");

  return {
    "x-amz-date": date,
    "x-amz-content-sha256": payloadHash,
    authorization: `AWS4-HMAC-SHA256 Credential=${creds.accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
  };
}
