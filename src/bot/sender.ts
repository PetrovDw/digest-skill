import { readFileSync } from "fs";
import { basename, join, dirname, resolve } from "path";
import { fileURLToPath } from "url";
import * as dotenv from "dotenv";

dotenv.config();

const __dirname = dirname(fileURLToPath(import.meta.url));
const DATA_DIR = join(__dirname, "../../data");
const BOT_API = "https://api.telegram.org";

function getBotConfig() {
  const token = process.env.TG_BOT_TOKEN;
  const chatId = process.env.TG_CHAT_ID;
  if (!token || !chatId) throw new Error("TG_BOT_TOKEN and TG_CHAT_ID not set in .env");
  return { token, chatId };
}

// Split long messages on bullet boundaries for Telegram's 4096 char limit
export function splitIntoChunks(text: string, maxLen = 4096): string[] {
  if (text.length <= maxLen) return [text];
  const chunks: string[] = [];
  const lines = text.split(/(?=\n• )/);
  let current = "";
  for (const line of lines) {
    if ((current + line).length > maxLen) {
      if (current) chunks.push(current.trim());
      current = line;
    } else {
      current += line;
    }
  }
  if (current.trim()) chunks.push(current.trim());
  return chunks;
}

async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs = 30_000): Promise<Response> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timeout);
  }
}

export async function sendDigest(summary: string, audioPath: string): Promise<void> {
  const { token, chatId } = getBotConfig();

  // Send text message(s)
  const chunks = splitIntoChunks(summary);
  for (const chunk of chunks) {
    const msgRes = await fetchWithTimeout(`${BOT_API}/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        text: chunk,
        parse_mode: "HTML",
        disable_web_page_preview: true,
      }),
    });
    if (!msgRes.ok) throw new Error(`sendMessage ${msgRes.status}: ${await msgRes.text()}`);
  }

  // Send audio via native FormData + Blob (Node 18+)
  const audioBytes = readFileSync(audioPath);
  const blob = new Blob([audioBytes], { type: "audio/mpeg" });

  const form = new FormData();
  form.append("chat_id", chatId);
  form.append("audio", blob, basename(audioPath));
  const audioTitle: Record<string, string> = {
    ru: "Аудиодайджест", en: "Audio Digest", he: "תקציר שמע",
    ar: "ملخص صوتي", de: "Audio-Digest", fr: "Résumé audio",
  };
  const lang = process.env.DIGEST_LANGUAGE ?? "ru";
  form.append("title", audioTitle[lang] ?? "Audio Digest");

    const audioRes = await fetchWithTimeout(`${BOT_API}/bot${token}/sendAudio`, {
      method: "POST",
      body: form,
    });
  if (!audioRes.ok) throw new Error(`sendAudio ${audioRes.status}: ${await audioRes.text()}`);
}

export async function main(): Promise<void> {
  const summary = readFileSync(join(DATA_DIR, "summary.html"), "utf8").trim();
  const audioPath = readFileSync(join(DATA_DIR, "audio_path.txt"), "utf8").trim();

  console.log("[sender] Sending to Telegram...");
  await sendDigest(summary, audioPath);
  console.log("[sender] Digest sent!");
}

const isMain = process.argv[1]
  ? fileURLToPath(import.meta.url) === resolve(process.argv[1])
  : false;

if (isMain) {
  await main();
}
