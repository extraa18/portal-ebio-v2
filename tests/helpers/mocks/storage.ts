export interface StoredMockObject {
  bucket: string;
  path: string;
  bytes: Uint8Array;
  contentType: string;
  createdAt: string;
}

export interface SupabaseStorageMockController {
  readonly uploadCalls: Array<{ bucket: string; path: string; size: number; contentType: string }>;
  readonly removeCalls: Array<{ bucket: string; paths: string[] }>;
  readonly signCalls: Array<{ bucket: string; path: string; expiresIn: number }>;
  putFile: (
    bucket: string,
    objectPath: string,
    bytes?: Uint8Array,
    contentType?: string,
    createdAt?: string,
  ) => void;
  hasFile: (bucket: string, objectPath: string) => boolean;
  listFiles: (bucket: string) => string[];
  setFailNextUpload: (message: string | null) => void;
  reset: () => void;
  handleFetch: (url: URL, init?: RequestInit) => Promise<Response> | null;
}

const BUCKET_MAX_BYTES: Record<string, number> = {
  "inventory-catalog": 2 * 1024 * 1024,
  "inventory-proofs": 3 * 1024 * 1024,
};

async function readBodyBytes(body: BodyInit | null | undefined): Promise<Uint8Array> {
  if (!body) return new Uint8Array();
  if (body instanceof Uint8Array) return body;
  if (body instanceof ArrayBuffer) return new Uint8Array(body);
  if (typeof body === "string") return new TextEncoder().encode(body);
  if (body instanceof Blob) return new Uint8Array(await body.arrayBuffer());
  if (body instanceof FormData) {
    for (const value of body.values()) {
      if (value instanceof Blob) {
        return new Uint8Array(await value.arrayBuffer());
      }
    }
    return new Uint8Array();
  }
  return new Uint8Array();
}

/**
 * In-process Supabase Storage REST mock intercepting calls from
 * `createSupabaseAdminClient().storage.from(...)` (`@supabase/supabase-js`).
 * Enforces real bucket limits (`2 MB` catalog, `3 MB` proofs) and tracks all objects.
 */
export function createSupabaseStorageMock(): SupabaseStorageMockController {
  const objects = new Map<string, StoredMockObject>();
  const uploadCalls: Array<{ bucket: string; path: string; size: number; contentType: string }> =
    [];
  const removeCalls: Array<{ bucket: string; paths: string[] }> = [];
  const signCalls: Array<{ bucket: string; path: string; expiresIn: number }> = [];
  let failNextUploadMessage: string | null = null;

  function objectKey(bucket: string, objectPath: string): string {
    return `${bucket}/${objectPath.replace(/^\/+/, "")}`;
  }

  function putFile(
    bucket: string,
    objectPath: string,
    bytes: Uint8Array = new Uint8Array([0xff, 0xd8, 0xff, 0xe0]),
    contentType = "image/jpeg",
    createdAt = new Date().toISOString(),
  ): void {
    const clean = objectPath.replace(/^\/+/, "");
    objects.set(objectKey(bucket, clean), {
      bucket,
      path: clean,
      bytes,
      contentType,
      createdAt,
    });
  }

  function hasFile(bucket: string, objectPath: string): boolean {
    return objects.has(objectKey(bucket, objectPath));
  }

  function listFiles(bucket: string): string[] {
    const out: string[] = [];
    for (const item of objects.values()) {
      if (item.bucket === bucket) out.push(item.path);
    }
    return out.sort();
  }

  function reset(): void {
    objects.clear();
    uploadCalls.length = 0;
    removeCalls.length = 0;
    signCalls.length = 0;
    failNextUploadMessage = null;
  }

  async function handleStorageRequest(url: URL, init?: RequestInit): Promise<Response> {
    const method = (init?.method ?? "GET").toUpperCase();
    const pathname = url.pathname;

    // 1. Create Signed URL: POST /storage/v1/object/sign/<bucket>/<path>
    const signMatch = /^\/storage\/v1\/object\/sign\/([^/]+)\/(.+)$/.exec(pathname);
    if (method === "POST" && signMatch) {
      const bucket = decodeURIComponent(signMatch[1] ?? "");
      const objectPath = decodeURIComponent(signMatch[2] ?? "");
      let expiresIn = 900;
      if (init?.body) {
        try {
          const parsed = JSON.parse(String(init.body)) as { expiresIn?: number };
          if (typeof parsed.expiresIn === "number") expiresIn = parsed.expiresIn;
        } catch {
          // Ignore malformed JSON
        }
      }
      signCalls.push({ bucket, path: objectPath, expiresIn });
      if (!hasFile(bucket, objectPath)) {
        return new Response(
          JSON.stringify({ statusCode: "404", error: "not_found", message: "Object not found" }),
          { status: 404, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response(
        JSON.stringify({
          signedURL: `/object/sign/${bucket}/${objectPath}?token=mock-signed-token`,
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }

    // 2. List objects: POST /storage/v1/object/list/<bucket>
    const listMatch = /^\/storage\/v1\/object\/list\/([^/]+)$/.exec(pathname);
    if (method === "POST" && listMatch) {
      const bucket = decodeURIComponent(listMatch[1] ?? "");
      let prefix = "";
      let limit = 100;
      let offset = 0;
      if (init?.body) {
        try {
          const parsed = JSON.parse(String(init.body)) as {
            prefix?: string;
            limit?: number;
            offset?: number;
          };
          prefix = (parsed.prefix ?? "").replace(/^\/+/, "");
          if (typeof parsed.limit === "number" && parsed.limit > 0) {
            limit = Math.min(parsed.limit, 500);
          }
          if (typeof parsed.offset === "number" && parsed.offset >= 0) {
            offset = parsed.offset;
          }
        } catch {
          prefix = "";
        }
      }
      const items = [...objects.values()]
        .filter((obj) => obj.bucket === bucket && (!prefix || obj.path.startsWith(prefix)))
        .sort((a, b) => a.path.localeCompare(b.path))
        .slice(offset, offset + limit)
        .map((obj) => ({
          name: prefix ? obj.path.slice(prefix.length).replace(/^\/+/, "") : obj.path,
          id: `mock-${obj.path}`,
          created_at: obj.createdAt,
          updated_at: obj.createdAt,
          metadata: { size: obj.bytes.byteLength, mimetype: obj.contentType },
        }));
      return new Response(JSON.stringify(items), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    // 3. Remove objects: DELETE /storage/v1/object/<bucket>
    const removeMatch = /^\/storage\/v1\/object\/([^/]+)$/.exec(pathname);
    if (method === "DELETE" && removeMatch) {
      const bucket = decodeURIComponent(removeMatch[1] ?? "");
      let prefixes: string[] = [];
      if (init?.body) {
        try {
          const parsed = JSON.parse(String(init.body)) as { prefixes?: string[] };
          if (Array.isArray(parsed.prefixes)) prefixes = parsed.prefixes;
        } catch {
          prefixes = [];
        }
      }
      removeCalls.push({ bucket, paths: prefixes });
      const deleted = [];
      for (const p of prefixes) {
        const key = objectKey(bucket, p);
        if (objects.delete(key)) {
          deleted.push({ name: p, bucket_id: bucket });
        }
      }
      return new Response(JSON.stringify(deleted), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    // 4. Upload object: POST/PUT /storage/v1/object/<bucket>/<path>
    const uploadMatch = /^\/storage\/v1\/object\/([^/]+)\/(.+)$/.exec(pathname);
    if ((method === "POST" || method === "PUT") && uploadMatch) {
      const bucket = decodeURIComponent(uploadMatch[1] ?? "");
      const objectPath = decodeURIComponent(uploadMatch[2] ?? "");

      if (failNextUploadMessage) {
        const msg = failNextUploadMessage;
        failNextUploadMessage = null;
        return new Response(
          JSON.stringify({ statusCode: "500", error: "InternalError", message: msg }),
          { status: 500, headers: { "Content-Type": "application/json" } },
        );
      }

      const bytes = await readBodyBytes(init?.body);
      const maxBytes = BUCKET_MAX_BYTES[bucket] ?? 3 * 1024 * 1024;
      if (bytes.byteLength > maxBytes) {
        return new Response(
          JSON.stringify({
            statusCode: "413",
            error: "Payload too large",
            message: "The object exceeded the maximum allowed size",
          }),
          { status: 413, headers: { "Content-Type": "application/json" } },
        );
      }

      const headers = new Headers(init?.headers);
      const contentType = headers.get("content-type") ?? "application/octet-stream";
      putFile(bucket, objectPath, bytes, contentType);
      uploadCalls.push({ bucket, path: objectPath, size: bytes.byteLength, contentType });

      return new Response(
        JSON.stringify({ Id: `mock-${objectPath}`, Key: `${bucket}/${objectPath}` }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }

    return new Response(
      JSON.stringify({
        statusCode: "404",
        error: "not_found",
        message: `Unhandled mock route: ${method} ${pathname}`,
      }),
      { status: 404, headers: { "Content-Type": "application/json" } },
    );
  }

  return {
    uploadCalls,
    removeCalls,
    signCalls,
    putFile,
    hasFile,
    listFiles,
    setFailNextUpload: (msg) => {
      failNextUploadMessage = msg;
    },
    reset,
    handleFetch: (url, init) => {
      const configuredSupabase = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
      const supabaseOrigin = configuredSupabase ? new URL(configuredSupabase).origin : null;
      if (
        supabaseOrigin &&
        url.origin === supabaseOrigin &&
        url.pathname.startsWith("/storage/v1/")
      ) {
        return handleStorageRequest(url, init);
      }
      return null;
    },
  };
}
