import Database from "better-sqlite3";
import { join, dirname } from "path";
import { fileURLToPath } from "url";
import { mkdirSync } from "fs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const DB_PATH = join(__dirname, "../../data/digest.db");

mkdirSync(join(__dirname, "../../data"), { recursive: true });

const db = new Database(DB_PATH);

db.exec(`
  CREATE TABLE IF NOT EXISTS posts (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    canonical_id  TEXT UNIQUE,
    text_hash     TEXT,
    channel       TEXT NOT NULL,
    message_id    INTEGER NOT NULL,
    date          INTEGER NOT NULL,
    text          TEXT NOT NULL,
    url           TEXT NOT NULL,
    created_at    INTEGER DEFAULT (unixepoch())
  );

  CREATE INDEX IF NOT EXISTS idx_posts_text_hash ON posts(text_hash);
  CREATE INDEX IF NOT EXISTS idx_posts_date ON posts(date);

  CREATE TABLE IF NOT EXISTS digests (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    period      TEXT NOT NULL,
    date        TEXT NOT NULL,
    summary     TEXT,
    audio_path  TEXT,
    sent_at     INTEGER,
    created_at  INTEGER DEFAULT (unixepoch())
  );
`);

export interface PostRecord {
  canonical_id: string;
  text_hash: string;
  channel: string;
  message_id: number;
  date: number;
  text: string;
  url: string;
}

const stmtInsertPost = db.prepare<PostRecord>(`
  INSERT OR IGNORE INTO posts (canonical_id, text_hash, channel, message_id, date, text, url)
  VALUES (@canonical_id, @text_hash, @channel, @message_id, @date, @text, @url)
`);

const stmtExistsCanonical = db.prepare<[string], { cnt: number }>(
  "SELECT COUNT(*) as cnt FROM posts WHERE canonical_id = ?"
);

const stmtExistsHash = db.prepare<[string], { cnt: number }>(
  "SELECT COUNT(*) as cnt FROM posts WHERE text_hash = ?"
);

const stmtGetPostsSince = db.prepare<[number], PostRecord>(
  "SELECT * FROM posts WHERE date >= ? ORDER BY date ASC"
);

export interface DigestRecord {
  period: string;
  date: string;
  summary?: string;
  audio_path?: string;
  sent_at?: number;
}

const stmtInsertDigest = db.prepare<DigestRecord>(`
  INSERT INTO digests (period, date, summary, audio_path, sent_at)
  VALUES (@period, @date, @summary, @audio_path, @sent_at)
`);

export const dbOps = {
  insertPost(post: PostRecord): boolean {
    const result = stmtInsertPost.run(post);
    return result.changes > 0;
  },

  existsCanonical(canonicalId: string): boolean {
    const row = stmtExistsCanonical.get(canonicalId);
    return (row?.cnt ?? 0) > 0;
  },

  existsHash(hash: string): boolean {
    const row = stmtExistsHash.get(hash);
    return (row?.cnt ?? 0) > 0;
  },

  getPostsSince(unixTs: number): PostRecord[] {
    return stmtGetPostsSince.all(unixTs);
  },

  saveDigest(record: DigestRecord): number {
    const result = stmtInsertDigest.run(record);
    return result.lastInsertRowid as number;
  },
};

export default db;
