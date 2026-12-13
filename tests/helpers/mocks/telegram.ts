export interface RecordedTelegramCall {
  method: string;
  token: string;
  body: Record<string, unknown>;
  timestamp: number;
}

export interface TelegramMockController {
  readonly calls: RecordedTelegramCall[];
  setExpectedToken: (token: string | null) => void;
  setOutage: (down: boolean) => void;
  setRateLimit: (retryAfterSeconds: number | null) => void;
  setMemberStatus: (chatId: string | number, userId: number, status: string) => void;
  setDefaultMemberStatus: (status: string) => void;
  setMethodDelay: (method: string, delayMs: number) => void;
  setMethodFailure: (method: string, mode: "network" | "http500" | "malformed" | null) => void;
  getWebhookUrl: () => string;
  reset: () => void;
  handleFetch: (url: URL, init?: RequestInit) => Promise<Response> | null;
}

const TELEGRAM_MAX_MESSAGE_LENGTH = 4096;

/**
 * In-process Telegram Bot API mock replicating real Telegram constraints:
 * - 4096-character limit on `sendMessage` & `editMessageText`
 * - 401 `Unauthorized` on invalid token
 * - 429 `Too Many Requests` with `parameters.retry_after`
 * - Configurable network outage, `getChatMember` statuses, and artificial delays
 */
export function createTelegramApiMock(): TelegramMockController {
  const calls: RecordedTelegramCall[] = [];
  let expectedToken: string | null = null;
  let isDown = false;
  let rateLimitRetryAfter: number | null = null;
  let defaultMemberStatus = "member";
  let nextMessageId = 1000;
  let registeredWebhookUrl = "";
  const memberStatuses = new Map<string, string>();
  const methodDelays = new Map<string, number>();
  const methodFailures = new Map<string, "network" | "http500" | "malformed">();

  function reset() {
    calls.length = 0;
    expectedToken = process.env.TELEGRAM_BOT_TOKEN?.trim() || "123456:TEST_BOT_TOKEN_MOCK";
    isDown = false;
    rateLimitRetryAfter = null;
    defaultMemberStatus = "member";
    nextMessageId = 1000;
    registeredWebhookUrl = "";
    memberStatuses.clear();
    methodDelays.clear();
    methodFailures.clear();
  }

  reset();

  async function handleFetch(url: URL, init?: RequestInit): Promise<Response> {
    const match = /^\/bot([^/]+)\/([A-Za-z0-9_]+)$/.exec(url.pathname);
    if (!match) {
      return new Response(
        JSON.stringify({ ok: false, error_code: 404, description: "Not Found" }),
        {
          status: 404,
          headers: { "Content-Type": "application/json" },
        },
      );
    }

    const token = match[1] ?? "";
    const method = match[2] ?? "";
    let body: Record<string, unknown> = {};
    if (init?.body) {
      try {
        body = JSON.parse(String(init.body)) as Record<string, unknown>;
      } catch {
        body = {};
      }
    }

    calls.push({ method, token, body, timestamp: Date.now() });

    const delayMs = methodDelays.get(method) ?? 0;
    if (delayMs > 0) {
      await new Promise((r) => setTimeout(r, delayMs));
    }

    if (isDown) {
      throw new Error(`connect ECONNREFUSED https://api.telegram.org/bot${token}/${method}`);
    }

    const injectedFailure = methodFailures.get(method);
    if (injectedFailure === "network") {
      throw new Error(`socket hang up https://api.telegram.org/bot${token}/${method}`);
    }
    if (injectedFailure === "http500") {
      return new Response(
        JSON.stringify({ ok: false, error_code: 500, description: "Internal Server Error" }),
        { status: 500, headers: { "Content-Type": "application/json" } },
      );
    }
    if (injectedFailure === "malformed") {
      return new Response(JSON.stringify({ ok: true, result: null }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    if (expectedToken && token !== expectedToken) {
      return new Response(
        JSON.stringify({ ok: false, error_code: 401, description: "Unauthorized" }),
        { status: 401, headers: { "Content-Type": "application/json" } },
      );
    }

    if (
      rateLimitRetryAfter !== null &&
      (method === "sendMessage" || method === "editMessageText")
    ) {
      return new Response(
        JSON.stringify({
          ok: false,
          error_code: 429,
          description: `Too Many Requests: retry after ${rateLimitRetryAfter}`,
          parameters: { retry_after: rateLimitRetryAfter },
        }),
        { status: 429, headers: { "Content-Type": "application/json" } },
      );
    }

    if (method === "sendMessage" || method === "editMessageText") {
      const text = typeof body.text === "string" ? body.text : "";
      if (text.length > TELEGRAM_MAX_MESSAGE_LENGTH) {
        return new Response(
          JSON.stringify({
            ok: false,
            error_code: 400,
            description: "Bad Request: message is too long",
          }),
          { status: 400, headers: { "Content-Type": "application/json" } },
        );
      }
      if (method === "sendMessage") {
        nextMessageId += 1;
        return new Response(
          JSON.stringify({
            ok: true,
            result: {
              message_id: nextMessageId,
              chat: { id: Number(body.chat_id) || -1001, type: "supergroup" },
              text,
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response(JSON.stringify({ ok: true, result: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    if (method === "getChatMember") {
      const key = `${String(body.chat_id)}:${String(body.user_id)}`;
      const status = memberStatuses.get(key) ?? defaultMemberStatus;
      return new Response(JSON.stringify({ ok: true, result: { status } }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    if (method === "setWebhook") {
      registeredWebhookUrl = typeof body.url === "string" ? body.url : "";
      return new Response(JSON.stringify({ ok: true, result: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    if (method === "getWebhookInfo") {
      return new Response(
        JSON.stringify({
          ok: true,
          result: {
            url: registeredWebhookUrl,
            has_custom_certificate: false,
            pending_update_count: 0,
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }

    if (method === "getMe") {
      return new Response(
        JSON.stringify({
          ok: true,
          result: {
            id: 123456,
            is_bot: true,
            first_name: "Portal E-BIO Uji",
            username: "ebio_test_bot",
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }

    return new Response(JSON.stringify({ ok: true, result: true }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  }

  return {
    calls,
    setExpectedToken: (token) => {
      expectedToken = token;
    },
    setOutage: (down) => {
      isDown = down;
    },
    setRateLimit: (sec) => {
      rateLimitRetryAfter = sec;
    },
    setMemberStatus: (chatId, userId, status) => {
      memberStatuses.set(`${String(chatId)}:${userId}`, status);
    },
    setDefaultMemberStatus: (status) => {
      defaultMemberStatus = status;
    },
    setMethodDelay: (method, delayMs) => {
      methodDelays.set(method, delayMs);
    },
    setMethodFailure: (method, mode) => {
      if (mode === null) {
        methodFailures.delete(method);
      } else {
        methodFailures.set(method, mode);
      }
    },
    getWebhookUrl: () => registeredWebhookUrl,
    reset,
    handleFetch: (url, init) => {
      if (url.origin === "https://api.telegram.org") {
        return handleFetch(url, init);
      }
      return null;
    },
  };
}
