import { TelegramClient } from "telegram";
import { StringSession } from "telegram/sessions/index.js";
import * as dotenv from "dotenv";

dotenv.config();

let _client: TelegramClient | null = null;

export async function getClient(): Promise<TelegramClient> {
  if (_client) return _client;

  const apiId = parseInt(process.env.TG_API_ID ?? "0", 10);
  const apiHash = process.env.TG_API_HASH ?? "";
  const sessionStr = process.env.TG_SESSION ?? "";

  if (!apiId || !apiHash) {
    throw new Error("TG_API_ID and TG_API_HASH not set in .env");
  }

  const session = new StringSession(sessionStr);
  const client = new TelegramClient(session, apiId, apiHash, {
    connectionRetries: 3,
  });

  await client.connect();
  _client = client;
  return client;
}

export async function disconnectClient(): Promise<void> {
  if (_client) {
    await _client.disconnect();
    _client = null;
  }
}
