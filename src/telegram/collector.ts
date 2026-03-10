import { getClient, disconnectClient } from "./client.js";
import { Api } from "telegram";
import { CHANNELS } from "../../config/channels.js";
import { writeFileSync, mkdirSync } from "fs";
import { join, dirname, resolve } from "path";
import { fileURLToPath } from "url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const DATA_DIR = join(__dirname, "../../data");

export interface RawPost {
  channel: string;
  messageId: number;
  date: number;
  text: string;
  url: string;
  forwardFromChannelId?: string;
  forwardFromMessageId?: number;
}

// Collect posts from all channels for the last `hoursBack` hours
export async function collectPosts(hoursBack = 12): Promise<RawPost[]> {
  const client = await getClient();
  const since = Math.floor(Date.now() / 1000) - hoursBack * 3600;
  const allPosts: RawPost[] = [];
  const failedChannels: string[] = [];

  for (const channel of CHANNELS) {
    try {
      const entity = await client.getEntity(channel);
      const messages = await client.getMessages(entity, { limit: 200 });

      for (const msg of messages) {
        if (!(msg instanceof Api.Message)) continue;
        if (msg.date < since) continue;
        if (!msg.message?.trim()) continue;

        const post: RawPost = {
          channel,
          messageId: msg.id,
          date: msg.date,
          text: msg.message,
          url: `https://t.me/${channel.replace(/^@/, "")}/${msg.id}`,
        };

        if (msg.fwdFrom?.fromId instanceof Api.PeerChannel) {
          post.forwardFromChannelId = msg.fwdFrom.fromId.channelId.toString();
          post.forwardFromMessageId = msg.fwdFrom.channelPost ?? undefined;
        }

        allPosts.push(post);
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error(`[collector] Failed: @${channel} — ${message}`);
      failedChannels.push(channel);
    }
  }

  if (failedChannels.length > 0) {
    console.warn(`[collector] ${failedChannels.length}/${CHANNELS.length} channels failed: ${failedChannels.join(", ")}`);
  }

  allPosts.sort((a, b) => a.date - b.date);
  return allPosts;
}

export async function main(): Promise<void> {
  const hoursBack = parseInt(process.argv[2] ?? "12", 10);
  console.log(`[collector] Fetching posts (${hoursBack}h) from ${CHANNELS.length} channels...`);

  const posts = await collectPosts(hoursBack);
  mkdirSync(DATA_DIR, { recursive: true });
  writeFileSync(join(DATA_DIR, "posts_raw.json"), JSON.stringify(posts, null, 2));
  console.log(`[collector] Saved ${posts.length} posts → data/posts_raw.json`);

  await disconnectClient();
}

const isMain = process.argv[1]
  ? fileURLToPath(import.meta.url) === resolve(process.argv[1])
  : false;

if (isMain) {
  await main();
}
