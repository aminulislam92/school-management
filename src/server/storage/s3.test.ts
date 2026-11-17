import { describe, expect, it } from "vitest";
import { objectUrl, s3Config, s3Store, type S3Config } from "./s3";
import { amzDate, EMPTY_SHA256, encodeSegment, sha256Hex, signS3 } from "./sigv4";

// The example credentials and answers from AWS's own documentation of Signature V4 for S3
// (sig-v4-header-based-auth.html): if these match, every S3-compatible service accepts us.
const AWS = { accessKeyId: "AKIAIOSFODNN7EXAMPLE", secretAccessKey: "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY", region: "us-east-1" };
const AT = new Date("2013-05-24T00:00:00Z");
const signatureOf = (h: Record<string, string>) => /Signature=([0-9a-f]{64})$/.exec(h.authorization)?.[1];

describe("S3 signature (AWS's examples)", () => {
  it("GET an object with a Range header", () => {
    const h = signS3({
      method: "GET",
      url: new URL("https://examplebucket.s3.amazonaws.com/test.txt"),
      payloadHash: EMPTY_SHA256,
      now: AT,
      creds: AWS,
      headers: { Range: "bytes=0-9" },
    });
    expect(signatureOf(h)).toBe("f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41");
    expect(h.authorization).toBe(
      "AWS4-HMAC-SHA256 Credential=AKIAIOSFODNN7EXAMPLE/20130524/us-east-1/s3/aws4_request, " +
        "SignedHeaders=host;range;x-amz-content-sha256;x-amz-date, Signature=f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41",
    );
    expect(h["x-amz-date"]).toBe("20130524T000000Z");
  });

  it("PUT an object whose name needs encoding", () => {
    const body = "Welcome to Amazon S3.";
    const h = signS3({
      method: "PUT",
      url: new URL(`https://examplebucket.s3.amazonaws.com/${encodeSegment("test$file.text")}`),
      payloadHash: sha256Hex(body),
      now: AT,
      creds: AWS,
      headers: { date: "Fri, 24 May 2013 00:00:00 GMT", "x-amz-storage-class": "REDUCED_REDUNDANCY" },
    });
    expect(signatureOf(h)).toBe("98ad721746da40c64f1a55b78f14c238d841ea1380cd77a1b5971af0ece108bd");
  });

  it("a list with a query string", () => {
    const h = signS3({
      method: "GET",
      url: new URL("https://examplebucket.s3.amazonaws.com/?max-keys=2&prefix=J"),
      payloadHash: EMPTY_SHA256,
      now: AT,
      creds: AWS,
    });
    expect(signatureOf(h)).toBe("34b48302e7b5fa45bde8084f4b7868a86f0a534bc59db6670ed5711ef69dc6f7");
  });

  it("dates and names", () => {
    expect(amzDate(new Date("2026-11-17T10:38:43.176Z"))).toBe("20261117T103843Z");
    expect(encodeSegment("a b+c*(x)!")).toBe("a%20b%2Bc%2A%28x%29%21");
    expect(sha256Hex("")).toBe(EMPTY_SHA256);
  });
});

describe("S3 settings", () => {
  const env = { S3_ENDPOINT: "https://abc.r2.cloudflarestorage.com/", S3_BUCKET: "school-files", S3_ACCESS_KEY_ID: "id", S3_SECRET_ACCESS_KEY: "secret" };

  it("reads .env, with defaults", () => {
    expect(s3Config(env)).toEqual({
      endpoint: "https://abc.r2.cloudflarestorage.com",
      region: "us-east-1",
      bucket: "school-files",
      accessKeyId: "id",
      secretAccessKey: "secret",
      pathStyle: true,
    });
    expect(s3Config({ ...env, S3_REGION: "auto", S3_FORCE_PATH_STYLE: "false" })).toMatchObject({ region: "auto", pathStyle: false });
  });

  it("names what is missing, never the secret", () => {
    expect(() => s3Config({ S3_ENDPOINT: "https://x.test", S3_SECRET_ACCESS_KEY: "top-secret" })).toThrow(
      "STORAGE_DRIVER=s3 needs S3_BUCKET, S3_ACCESS_KEY_ID in .env",
    );
    expect(() => s3Config({ ...env, S3_ENDPOINT: "abc.r2.cloudflarestorage.com" })).toThrow("S3_ENDPOINT must look like https://host");
  });

  it("builds addresses both ways and refuses unsafe keys", () => {
    const cfg = { endpoint: "https://s3.example.com", bucket: "files", pathStyle: true };
    expect(objectUrl(cfg, "schools/12/logo-ab.png").href).toBe("https://s3.example.com/files/schools/12/logo-ab.png");
    expect(objectUrl({ ...cfg, pathStyle: false }, "schools/12/logo-ab.png").href).toBe("https://files.s3.example.com/schools/12/logo-ab.png");
    expect(objectUrl({ ...cfg, endpoint: "http://localhost:9000" }, "a.pdf").href).toBe("http://localhost:9000/files/a.pdf");
    expect(() => objectUrl(cfg, "../x.png")).toThrow("Unsafe");
  });
});

describe("S3 store (a fake S3)", () => {
  const cfg: S3Config = { ...AWS, endpoint: "https://s3.example.com", bucket: "files", pathStyle: true };

  /** An in-memory bucket that answers like S3 and remembers what it was sent. */
  function fakeS3(fail: number[] = []) {
    const files = new Map<string, Buffer>();
    const calls: { method: string; path: string; headers: Record<string, string> }[] = [];
    const fetchFn = async (url: URL, init: RequestInit) => {
      const method = init.method ?? "GET";
      const headers = init.headers as Record<string, string>;
      calls.push({ method, path: url.pathname, headers });
      const status = fail.shift();
      if (status) return new Response("<Error><Code>InternalError</Code></Error>", { status });
      const key = url.pathname;
      if (method === "PUT") {
        files.set(key, Buffer.from(init.body as Uint8Array));
        return new Response(null, { status: 200 });
      }
      if (method === "DELETE") {
        files.delete(key);
        return new Response(null, { status: 204 });
      }
      const body = files.get(key);
      if (!body) return new Response("<Error><Code>NoSuchKey</Code></Error>", { status: 404 });
      return new Response(method === "HEAD" ? null : new Uint8Array(body), { status: 200, headers: { "content-length": String(body.length) } });
    };
    return { files, calls, store: s3Store(cfg, fetchFn, () => AT) };
  }

  it("puts, gets, heads and deletes", async () => {
    const { store, calls } = fakeS3();
    await store.put("schools/1/logo-x.png", Buffer.from("hello"));
    expect(calls[0].path).toBe("/files/schools/1/logo-x.png");
    expect(calls[0].headers["content-type"]).toBe("image/png");
    expect(calls[0].headers["x-amz-content-sha256"]).toBe(sha256Hex("hello"));
    expect(calls[0].headers.authorization).toContain("SignedHeaders=content-type;host;x-amz-content-sha256;x-amz-date");

    expect((await store.get("schools/1/logo-x.png"))?.toString()).toBe("hello");
    expect(await store.head("schools/1/logo-x.png")).toBe(5);
    await store.delete("schools/1/logo-x.png");
    expect(await store.get("schools/1/logo-x.png")).toBeNull();
    expect(await store.head("schools/1/logo-x.png")).toBeNull();
    await store.delete("schools/1/logo-x.png"); // deleting twice is fine
  });

  it("tries a 5xx once more, then says what S3 said", async () => {
    const once = fakeS3([503]);
    await once.store.put("a.pdf", Buffer.from("x"));
    expect(once.calls).toHaveLength(2);
    expect(once.files.size).toBe(1);

    const twice = fakeS3([500, 500]);
    await expect(twice.store.get("a.pdf")).rejects.toThrow("S3 GET a.pdf: 500 InternalError");
  });

  it("never sends an unsafe key", async () => {
    const { store, calls } = fakeS3();
    await expect(store.put("../escape.png", Buffer.from("x"))).rejects.toThrow("Unsafe");
    expect(calls).toHaveLength(0);
  });
});
