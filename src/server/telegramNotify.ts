import fs from "fs";
import os from "os";
import path from "path";

function cleanSingleLine(text: string, maxLen: number): string {
  const cleaned = String(text || "")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return "";
  if (cleaned.length <= maxLen) return cleaned;
  return `${cleaned.slice(0, maxLen - 3).trimEnd()}...`;
}

function resolveChatId(): string {
  const envChatId = (process.env.TELEGRAM_CHAT_ID || "").trim();
  if (envChatId) return envChatId;

  try {
    const cfgPath = path.join(os.homedir(), "tools", "zena-notifier", "telegram_config.json");
    if (fs.existsSync(cfgPath)) {
      const parsed = JSON.parse(fs.readFileSync(cfgPath, "utf-8")) as { chat_id?: unknown };
      if (parsed && parsed.chat_id !== undefined && parsed.chat_id !== null) {
        return String(parsed.chat_id).trim();
      }
    }
  } catch {
    // Ignore local config read failure
  }
  return "";
}

/**
 * Send a non-blocking `[ZENA]` task notification to Telegram via env credentials.
 */
export function notifyZenaTelegram(
  taskLabel: string,
  status: "완료" | "오류" = "완료",
  detail?: string
): void {
  const token = (process.env.TELEGRAM_BOT_TOKEN || "").trim();
  const chatId = resolveChatId();
  if (!token || !chatId) return;

  const label = cleanSingleLine(taskLabel, 40) || "워크플로";
  const detailText = cleanSingleLine(detail || "", status === "오류" ? 50 : 40);
  const text =
    status === "오류"
      ? `[ZENA] ${label} 작업 오류${detailText ? ` (${detailText})` : ""}`
      : `[ZENA] ${label} 작업 처리 완료${detailText ? ` (${detailText})` : ""}`;

  const body = new URLSearchParams({ chat_id: chatId, text });
  void fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8" },
    body: body.toString(),
    signal: AbortSignal.timeout(5000),
  }).catch(() => {});
}
