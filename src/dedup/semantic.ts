import OpenAI from "openai";
import * as dotenv from "dotenv";
import type { PostRecord } from "../db/database.js";

dotenv.config();

const openai = new OpenAI({ timeout: 30_000, maxRetries: 2 });

function cosineSimilarity(a: number[], b: number[]): number {
  let dot = 0, normA = 0, normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

// Fetch embeddings in batches (API limit: 2048 texts per call)
async function getEmbeddings(texts: string[]): Promise<number[][]> {
  const BATCH = 100;
  const results: number[][] = [];

  for (let i = 0; i < texts.length; i += BATCH) {
    const batch = texts.slice(i, i + BATCH);
    const response = await openai.embeddings.create({
      model: "text-embedding-3-small",
      input: batch,
    });
    results.push(...response.data.map((d) => d.embedding));
    if (i + BATCH < texts.length) {
      process.stdout.write(`\r[semantic] Embeddings: ${Math.min(i + BATCH, texts.length)}/${texts.length}`);
    }
  }
  console.log(`\r[semantic] Embeddings computed: ${texts.length} posts`);
  return results;
}

// Semantic dedup via greedy clustering with cosine similarity
// threshold 0.93: removes rephrased duplicates, preserves distinct facts
export async function semanticDedup(
  posts: PostRecord[],
  threshold = 0.93
): Promise<PostRecord[]> {
  if (posts.length <= 1) return posts;

  console.log(`[semantic] Computing embeddings for ${posts.length} posts...`);
  const embeddings = await getEmbeddings(posts.map((p) => p.text));

  // Greedy clustering: first post in cluster is the representative
  const kept = new Set<number>();
  const merged = new Set<number>();

  for (let i = 0; i < posts.length; i++) {
    if (merged.has(i)) continue;
    kept.add(i);

    for (let j = i + 1; j < posts.length; j++) {
      if (merged.has(j)) continue;
      const sim = cosineSimilarity(embeddings[i], embeddings[j]);
      if (sim >= threshold) {
        merged.add(j);
      }
    }
  }

  const result = [...kept].map((i) => posts[i]);
  console.log(`[semantic] ${posts.length} → ${result.length} posts (threshold ${threshold})`);
  return result;
}
