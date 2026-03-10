// One-time script to generate TG_SESSION: npm run auth
import { TelegramClient } from "telegram";
import { StringSession } from "telegram/sessions/index.js";
import qrcode from "qrcode-terminal";
import * as dotenv from "dotenv";
import { fileURLToPath } from "url";
import { resolve } from "path";

dotenv.config();

export async function main(): Promise<void> {
  const apiId = parseInt(process.env.TG_API_ID ?? "0", 10);
  const apiHash = process.env.TG_API_HASH ?? "";

  if (!apiId || !apiHash) {
    console.error("Set TG_API_ID and TG_API_HASH in .env");
    process.exit(1);
  }

  const client = new TelegramClient(new StringSession(""), apiId, apiHash, {
    connectionRetries: 5,
  });

  await client.connect();
  console.log("Connected\n");
  console.log("Open Telegram → Settings → Devices → Link Desktop Device");
  console.log("Scan the QR code below:\n");

  await client.signInUserWithQrCode(
    { apiId, apiHash },
    {
      qrCode: async (code) => {
        qrcode.generate(`tg://login?token=${code.token.toString("base64url")}`, { small: true });
      },
      password: async () => {
        const { createInterface } = await import("readline");
        const rl = createInterface({ input: process.stdin, output: process.stdout });
        return new Promise((resolvePassword) => {
          rl.question("2FA password: ", (ans) => {
            rl.close();
            resolvePassword(ans.trim());
          });
        });
      },
      onError: async (err) => {
        console.error("Error:", err.message);
        return true;
      },
    }
  );

  const session = client.session.save() as unknown as string;
  console.log("\nAuth successful!");
  console.log("Add to .env:\n");
  console.log(`TG_SESSION=${session}`);

  await client.disconnect();
}

const isMain = process.argv[1]
  ? fileURLToPath(import.meta.url) === resolve(process.argv[1])
  : false;

if (isMain) {
  await main();
  process.exit(0);
}
