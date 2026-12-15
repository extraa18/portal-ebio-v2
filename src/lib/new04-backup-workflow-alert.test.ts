import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";

const WORKFLOW_PATH = path.resolve(process.cwd(), ".github/workflows/backup-db.yml");

function getCurlBinary(): string {
  return process.platform === "win32" ? "curl.exe" : "curl";
}

function buildPayloadWithJqOrNode(chatId: string, runUrl: string): string {
  const text = `[PERINGATAN BACKUP PORTAL E-BIO] Cadangan mingguan database GAGAL dijalankan. Segera periksa log GitHub Actions: ${runUrl}`;
  const jqCheck = spawnSync(
    "jq",
    ["-n", "--arg", "chat_id", chatId, "--arg", "text", text, "{chat_id: $chat_id, text: $text}"],
    { encoding: "utf8" },
  );
  if (jqCheck.status === 0 && jqCheck.stdout.trim()) {
    return jqCheck.stdout;
  }
  return JSON.stringify({ chat_id: chatId, text });
}

describe("NEW-04 — backup-db.yml Telegram Failure Alert (jq JSON + curl --data-binary @file)", () => {
  it("builds JSON via jq, sends via curl --data-binary @file without BOT_TOKEN in argv, and delivers valid JSON to a real local echo server", async () => {
    const workflow = fs.readFileSync(WORKFLOW_PATH, "utf8");
    const notifySectionIdx = workflow.indexOf("Notify Telegram admin if backup failed");
    expect(notifySectionIdx).toBeGreaterThan(-1);
    const notifySection = workflow.slice(notifySectionIdx);

    // 1. Structural requirements: uses jq, uses --data-binary @file, keeps BOT_TOKEN out of curl argv
    expect(notifySection).toContain("jq ");
    expect(notifySection).toContain("--data-binary");
    expect(notifySection).toContain("--config -");
    expect(notifySection).not.toContain("data = '${PAYLOAD}'");

    // Extract the `curl ... <<EOF ... EOF` block verbatim from the workflow
    const curlBlockMatch = notifySection.match(
      /curl\s+([^\n]+)--config\s+-\s+<<EOF[^\n]*\n([\s\S]*?)\n\s*EOF/,
    );
    expect(curlBlockMatch, "workflow must have curl --config - <<EOF block").not.toBeNull();
    const curlArgsLine = curlBlockMatch![1]!.trim();
    const configTemplate = curlBlockMatch![2]!;

    // Token must ONLY appear in stdin config, NEVER in curl CLI arguments
    expect(curlArgsLine).not.toContain("BOT_TOKEN");
    expect(configTemplate).toContain("BOT_TOKEN");

    // 2. Execute the real curl binary against a local loopback echo server using the workflow's exact config
    let receivedMethod = "";
    let receivedPath = "";
    let receivedContentType = "";
    let receivedBody = "";

    const server = http.createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on("data", (c: Buffer) => chunks.push(c));
      req.on("end", () => {
        receivedMethod = req.method ?? "";
        receivedPath = req.url ?? "";
        receivedContentType = String(req.headers["content-type"] ?? "");
        receivedBody = Buffer.concat(chunks).toString("utf8");
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end('{"ok":true}');
      });
    });

    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const addr = server.address();
    const port = typeof addr === "object" && addr ? addr.port : 0;

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "ebio-new04-"));
    const payloadFile = path.join(tmpDir, "payload.json");
    const chatId = "-1009876543210";
    const runUrl = 'https://github.com/org/repo/actions/runs/999?note="quoted"&a=1';
    const expectedText = `[PERINGATAN BACKUP PORTAL E-BIO] Cadangan mingguan database GAGAL dijalankan. Segera periksa log GitHub Actions: ${runUrl}`;
    const payloadJson = buildPayloadWithJqOrNode(chatId, runUrl);
    fs.writeFileSync(payloadFile, payloadJson, "utf8");

    try {
      const renderedConfig = configTemplate
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean)
        .map((line) =>
          line
            .replace("https://api.telegram.org", `http://127.0.0.1:${port}`)
            .replaceAll("${BOT_TOKEN}", "123456:TEST_TOKEN_SECRET")
            .replaceAll("${PAYLOAD}", payloadJson.trim())
            .replaceAll("${PAYLOAD_FILE}", payloadFile.replace(/\\/g, "/"))
            .replaceAll("$PAYLOAD_FILE", payloadFile.replace(/\\/g, "/")),
        )
        .join("\n");

      const parsedCliArgs = curlArgsLine
        .split(/\s+/)
        .filter(Boolean)
        .map((tok) =>
          tok
            .replace(/^["']|["']$/g, "")
            .replaceAll("${PAYLOAD_FILE}", payloadFile)
            .replaceAll("$PAYLOAD_FILE", payloadFile),
        );
      const args = [...parsedCliArgs, "--config", "-"];

      const curlResult = await new Promise<{ status: number | null; stderr: string }>(
        (resolve, reject) => {
          const proc = spawn(getCurlBinary(), args, { stdio: ["pipe", "pipe", "pipe"] });
          let stderr = "";
          proc.stderr.on("data", (d: Buffer) => {
            stderr += d.toString("utf8");
          });
          proc.on("error", reject);
          proc.on("close", (status) => resolve({ status, stderr }));
          proc.stdin.end(`${renderedConfig}\n`);
        },
      );

      expect(curlResult.status, `curl failed: ${curlResult.stderr}`).toBe(0);
      expect(receivedMethod).toBe("POST");
      expect(receivedPath).toBe("/bot123456:TEST_TOKEN_SECRET/sendMessage");
      expect(receivedContentType.toLowerCase()).toContain("application/json");

      const parsed = JSON.parse(receivedBody) as { chat_id?: string; text?: string };
      expect(parsed.chat_id).toBe(chatId);
      expect(parsed.text).toBe(expectedText);
    } finally {
      server.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
