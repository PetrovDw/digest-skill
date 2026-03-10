import { readFileSync, writeFileSync, mkdirSync, readdirSync, unlinkSync } from "fs";
import { join, dirname, resolve } from "path";
import { fileURLToPath } from "url";
import * as dotenv from "dotenv";

dotenv.config();

const __dirname = dirname(fileURLToPath(import.meta.url));
const DATA_DIR = join(__dirname, "../../data");
const TMP_DIR = join(DATA_DIR, "tmp_audio");

interface DialogueLine {
  speaker: "A" | "B";
  text: string;
}

// Parse dialogue script: [A] text or [B] text
export function parseDialogue(script: string): DialogueLine[] {
  const lines: DialogueLine[] = [];
  const regex = /^\[(A|B)\]\s*(.+)/gm;
  let match;
  while ((match = regex.exec(script)) !== null) {
    lines.push({
      speaker: match[1] as "A" | "B",
      text: match[2].trim(),
    });
  }
  return lines;
}

interface TtsOptions {
  prevText?: string;
  nextText?: string;
}

async function ttsSegment(text: string, voice: string, falKey: string, opts: TtsOptions = {}): Promise<Buffer> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30_000);

  let response: Response;
  try {
    response = await fetch("https://fal.run/fal-ai/elevenlabs/tts/eleven-v3", {
      method: "POST",
      headers: {
        Authorization: `Key ${falKey}`,
        "Content-Type": "application/json",
      },
      signal: controller.signal,
      body: JSON.stringify({
        text,
        voice,
        language_code: process.env.DIGEST_LANGUAGE ?? "ru",
        apply_text_normalization: "auto",
        // v3 voice settings: more expressive for podcast dialogue
        voice_settings: {
          stability: 0.45,        // lower = more expressive/varied intonation
          similarity_boost: 0.75,
          style: 0.35,             // style exaggeration for natural delivery
          use_speaker_boost: true,
        },
        // Context helps v3 produce better prosody at segment boundaries
        ...(opts.prevText ? { previous_text: opts.prevText } : {}),
        ...(opts.nextText ? { next_text: opts.nextText } : {}),
      }),
    });
  } finally {
    clearTimeout(timeout);
  }

  if (!response.ok) {
    const err = await response.text();
    throw new Error(`fal.ai API error ${response.status}: ${err}`);
  }

  const result = (await response.json()) as { audio: { url: string } };
  const audioRes = await fetch(result.audio.url);
  if (!audioRes.ok) throw new Error(`Failed to download audio: ${audioRes.status}`);

  return Buffer.from(await audioRes.arrayBuffer());
}

export async function generatePodcast(scriptPath: string, outputPath: string): Promise<void> {
  const falKey = process.env.FAL_KEY;
  if (!falKey) throw new Error("FAL_KEY not set in .env");

  const voiceA = process.env.ELEVENLABS_VOICE_MALE ?? "Charlie";
  const voiceB = process.env.ELEVENLABS_VOICE_FEMALE ?? "Charlotte";

  const script = readFileSync(scriptPath, "utf8").trim();
  const lines = parseDialogue(script);

  if (lines.length === 0) {
    throw new Error("No dialogue lines found in script (expected [A]/[B] format)");
  }

  console.log(`[tts] Generating ${lines.length} segments (${voiceA} / ${voiceB})...`);

  mkdirSync(TMP_DIR, { recursive: true });
  const segments: Buffer[] = [];

  for (let i = 0; i < lines.length; i++) {
    const { speaker, text } = lines[i];
    const voice = speaker === "A" ? voiceA : voiceB;
    console.log(`[tts] [${i + 1}/${lines.length}] ${speaker} (${voice}): ${text.slice(0, 50)}...`);

    // Pass neighboring lines as context so v3 can match prosody at boundaries
    const prevText = i > 0 ? lines[i - 1].text : undefined;
    const nextText = i < lines.length - 1 ? lines[i + 1].text : undefined;

    const audio = await ttsSegment(text, voice, falKey, { prevText, nextText });
    segments.push(audio);
  }

  // Concatenate MP3 segments (MP3 is a streaming format, direct concat works)
  const combined = Buffer.concat(segments);
  writeFileSync(outputPath, combined);

  // Cleanup tmp
  try {
    for (const f of readdirSync(TMP_DIR)) unlinkSync(join(TMP_DIR, f));
  } catch { /* ignore */ }
}

export async function main(): Promise<void> {
  const scriptPath = join(DATA_DIR, "summary_plain.txt");
  const date = new Date().toISOString().slice(0, 10);
  const outputPath = join(DATA_DIR, `audio_${date}.mp3`);

  console.log("[tts] Generating podcast audio via fal.ai ElevenLabs...");
  await generatePodcast(scriptPath, outputPath);

  writeFileSync(join(DATA_DIR, "audio_path.txt"), outputPath);
  console.log(`[tts] Podcast saved → ${outputPath}`);
}

const isMain = process.argv[1]
  ? fileURLToPath(import.meta.url) === resolve(process.argv[1])
  : false;

if (isMain) {
  await main();
}
