import { NextRequest } from "next/server";

export const TEST_ORIGIN = "https://portal-ebio.test";

type AfterTask = () => void | Promise<void>;
const pendingAfterTasks: AfterTask[] = [];

export function enqueueAfterCallback(task: AfterTask | Promise<unknown>): void {
  if (typeof task === "function") {
    pendingAfterTasks.push(task);
  } else {
    pendingAfterTasks.push(async () => {
      await task;
    });
  }
}

/**
 * Awaits and drains all background callbacks scheduled via Next.js `after(...)`
 * during route handler invocations.
 */
export async function flushAfterCallbacks(): Promise<void> {
  while (pendingAfterTasks.length > 0) {
    const batch = pendingAfterTasks.splice(0, pendingAfterTasks.length);
    for (const task of batch) {
      await task();
    }
  }
}

export function clearAfterCallbacks(): void {
  pendingAfterTasks.length = 0;
}

export interface CreateRequestOptions {
  method?: string;
  body?: unknown;
  rawBody?: string;
  formData?: FormData;
  headers?: Record<string, string>;
  searchParams?: Record<string, string>;
  ip?: string;
  origin?: string;
}

/**
 * Constructs a real `NextRequest` suitable for passing directly into Next.js App Router
 * Route Handler functions (`GET`, `POST`, `PUT`, `PATCH`, `DELETE`).
 */
export function createNextRequest(path: string, options: CreateRequestOptions = {}): NextRequest {
  const baseOrigin = options.origin ?? process.env.NEXT_PUBLIC_APP_URL ?? TEST_ORIGIN;
  const url = path.startsWith("http") ? new URL(path) : new URL(path, baseOrigin);

  if (options.searchParams) {
    for (const [k, v] of Object.entries(options.searchParams)) {
      url.searchParams.set(k, v);
    }
  }

  const method = (options.method ?? "GET").toUpperCase();
  const headers = new Headers(options.headers);

  if (options.ip && !headers.has("x-forwarded-for")) {
    headers.set("x-forwarded-for", options.ip);
  }

  let body: BodyInit | undefined;
  if (options.formData) {
    body = options.formData;
  } else if (options.rawBody !== undefined) {
    body = options.rawBody;
  } else if (options.body !== undefined) {
    if (!headers.has("content-type")) {
      headers.set("content-type", "application/json");
    }
    body = JSON.stringify(options.body);
  }

  return new NextRequest(url, {
    method,
    headers,
    ...(body !== undefined && method !== "GET" && method !== "HEAD" ? { body } : {}),
  });
}

export interface RouteHandlerResult<TJson = Record<string, unknown>> {
  response: Response;
  status: number;
  headers: Headers;
  json: () => Promise<TJson>;
  text: () => Promise<string>;
}

/**
 * Invokes a Next.js 16 Route Handler directly as a function (`Request` -> `Response`),
 * supporting both static routes `(request)` and dynamic routes `(request, { params })`.
 */
export async function invokeRouteHandler<
  TJson = Record<string, unknown>,
  TParams extends Record<string, string> = Record<string, string>,
>(
  handler:
    | ((request: NextRequest) => Promise<Response> | Response)
    | ((
        request: NextRequest,
        context: { params: Promise<TParams> },
      ) => Promise<Response> | Response),
  request: NextRequest,
  options?: { params?: TParams; flushAfter?: boolean },
): Promise<RouteHandlerResult<TJson>> {
  const context = { params: Promise.resolve((options?.params ?? {}) as TParams) };
  const response = await (
    handler as (req: NextRequest, ctx: { params: Promise<TParams> }) => Promise<Response> | Response
  )(request, context);

  if (options?.flushAfter) {
    await flushAfterCallbacks();
  }

  return {
    response,
    status: response.status,
    headers: response.headers,
    json: async () => (await response.clone().json()) as TJson,
    text: async () => response.clone().text(),
  };
}
