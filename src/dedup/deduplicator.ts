import { createHash } from "crypto";
import { dbOps, type PostRecord } from "../db/database.js";
import type { RawPost } from "../telegram/collector.js";
import { readFileSync, writeFileSync } from "fs";
import { join, dirname, resolve } from "path";
import { fileURLToPath } from "url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const DATA_DIR = join(__dirname, "../../data");

function normalizeText(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, "")
    .replace(/\s+/g, " ")
    .trim();
}

function md5(str: string): string {
  return createHash("md5").update(str).digest("hex");
}

// Stage 1+2: forward_origin check + text hash dedup
export function deduplicatePosts(rawPosts: RawPost[]): PostRecord[] {
  const result: PostRecord[] = [];
  const sessionHashes = new Set<string>();
  const sessionCanonicals = new Set<string>();

  for (const post of rawPosts) {
    // Stage 1: forward_origin
    const canonicalId =
      post.forwardFromChannelId && post.forwardFromMessageId
        ? `${post.forwardFromChannelId}:${post.forwardFromMessageId}`
        : `${post.channel}:${post.messageId}`;

    if (dbOps.existsCanonical(canonicalId) || sessionCanonicals.has(canonicalId)) {
      continue;
    }

    // Stage 2: text hash
    const hash = md5(normalizeText(post.text));
    if (dbOps.existsHash(hash) || sessionHashes.has(hash)) {
      continue;
    }

    const record: PostRecord = {
      canonical_id: canonicalId,
      text_hash: hash,
      channel: post.channel,
      message_id: post.messageId,
      date: post.date,
      text: post.text,
      url: post.url,
    };

    dbOps.insertPost(record);
    sessionCanonicals.add(canonicalId);
    sessionHashes.add(hash);
    result.push(record);
  }

  return result;
}

import { semanticDedup } from "./semantic.js";

export async function main(): Promise<void> {
  const raw: RawPost[] = JSON.parse(readFileSync(join(DATA_DIR, "posts_raw.json"), "utf8"));
  console.log(`[dedup] Processing ${raw.length} posts...`);

  const afterHash = deduplicatePosts(raw);
  console.log(`[dedup] After hash dedup: ${afterHash.length}`);

  const unique = await semanticDedup(afterHash);

  writeFileSync(join(DATA_DIR, "posts_unique.json"), JSON.stringify(unique, null, 2));
  console.log(`[dedup] Final unique: ${unique.length} → data/posts_unique.json`);
}

const isMain = process.argv[1]
  ? fileURLToPath(import.meta.url) === resolve(process.argv[1])
  : false;

if (isMain) {
  await main();
}
