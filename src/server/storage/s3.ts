// S3-compatible file storage (T7.9): Cloudflare R2, Backblaze B2, DigitalOcean Spaces, Wasabi,
// MinIO or AWS — whichever the .env points at. Only what the app needs: put, get, delete (and
// head, for the copy script). The bucket stays PRIVATE: browsers still get files through
// /api/files/..., which checks the school, the login and the signed address first.
//   STORAGE_DRIVER=s3  S3_ENDPOINT  S3_REGION  S3_BUCKET  S3_ACCESS_KEY_ID  S3_SECRET_ACCESS_KEY
//   S3_FORCE_PATH_STYLE (true: endpoint/bucket/key; false: bucket.endpoint/key)
import { contentTypeFor, isSafeKey } from "./keys";
import { EMPTY_SHA256, encodeSegment, sha256Hex, signS3, type S3Credentials } from "./sigv4";

export type S3Config = S3Credentials & { endpoint: string; bucket: string; pathStyle: boolean };

export type S3Store = {
  put(key: string, body: Buffer): Promise<void>;
  get(key: string): Promise<Buffer | null>;
  delete(key: string): Promise<void>;
  /** The file's size, or null when it isn't there. */
  head(key: string): Promise<number | null>;
};

const NEEDED = ["S3_ENDPOINT", "S3_BUCKET", "S3_ACCESS_KEY_ID", "S3_SECRET_ACCESS_KEY"] as const;

/** The settings from the environment; names every missing one, never shows a secret. */
export function s3Config(env: Record<string, string | undefined> = process.env): S3Config {
  const missing = NEEDED.filter((name) => !env[name]?.trim());
  if (missing.length) throw new Error(`STORAGE_DRIVER=s3 needs ${missing.join(", ")} in .env`);
  const endpoint = env.S3_ENDPOINT!.trim().replace(/\/+$/, "");
  if (!/^https?:\/\/[^/]+$/.test(endpoint)) throw new Error(`S3_ENDPOINT must look like https://host (got "${endpoint}")`);
  return {
    endpoint,
    region: env.S3_REGION?.trim() || "us-east-1",
    bucket: env.S3_BUCKET!.trim(),
    accessKeyId: env.S3_ACCESS_KEY_ID!.trim(),
    secretAccessKey: env.S3_SECRET_ACCESS_KEY!.trim(),
    pathStyle: (env.S3_FORCE_PATH_STYLE ?? "true").trim().toLowerCase() !== "false",
  };
}

/** Where a key lives in the bucket. */
export function objectUrl(cfg: Pick<S3Config, "endpoint" | "bucket" | "pathStyle">, key: string): URL {
  if (!isSafeKey(key)) throw new Error(`Unsafe file key: ${key}`);
  const path = key.split("/").map(encodeSegment).join("/");
  const base = new URL(cfg.endpoint);
  return cfg.pathStyle
    ? new URL(`${base.origin}/${encodeSegment(cfg.bucket)}/${path}`)
    : new URL(`${base.protocol}//${cfg.bucket}.${base.host}/${path}`);
}

type Fetch = (url: URL, init: RequestInit) => Promise<Response>;

/** What S3 said, short (its XML error code), for the server log. Never the request's headers. */
async function failure(what: string, key: string, res: Response): Promise<Error> {
  const text = await res.text().catch(() => "");
  const code = /<Code>([^<]+)<\/Code>/.exec(text)?.[1];
  return new Error(`S3 ${what} ${key}: ${res.status}${code ? ` ${code}` : ""}`);
}

export function s3Store(cfg: S3Config, fetchFn: Fetch = (u, i) => fetch(u, i), now: () => Date = () => new Date()): S3Store {
  /** One request; a network error or a 5xx is tried once more (all of these are safe to repeat). */
  async function send(method: string, key: string, body?: Buffer): Promise<Response> {
    const url = objectUrl(cfg, key);
    const extra: Record<string, string> = body ? { "content-type": contentTypeFor(key) } : {};
    for (let attempt = 1; ; attempt++) {
      const headers = {
        ...extra,
        ...signS3({ method, url, payloadHash: body ? sha256Hex(body) : EMPTY_SHA256, now: now(), creds: cfg, headers: extra }),
      };
      try {
        const res = await fetchFn(url, {
          method,
          headers,
          body: body ? new Uint8Array(body) : undefined,
          signal: AbortSignal.timeout(30_000),
        });
        if (res.status >= 500 && attempt < 2) {
          await res.body?.cancel().catch(() => {});
          continue;
        }
        return res;
      } catch (e) {
        if (attempt >= 2) throw new Error(`S3 ${method} ${key}: ${(e as Error).message}`);
      }
    }
  }

  return {
    async put(key, body) {
      const res = await send("PUT", key, body);
      if (!res.ok) throw await failure("PUT", key, res);
      await res.body?.cancel().catch(() => {});
    },
    async get(key) {
      const res = await send("GET", key);
      if (res.status === 404) {
        await res.body?.cancel().catch(() => {});
        return null;
      }
      if (!res.ok) throw await failure("GET", key, res);
      return Buffer.from(await res.arrayBuffer());
    },
    async delete(key) {
      const res = await send("DELETE", key);
      // already gone is fine, like the local driver
      if (!res.ok && res.status !== 404) throw await failure("DELETE", key, res);
      await res.body?.cancel().catch(() => {});
    },
    async head(key) {
      const res = await send("HEAD", key);
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`S3 HEAD ${key}: ${res.status}`);
      return Number(res.headers.get("content-length") ?? 0);
    },
  };
}
