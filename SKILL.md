---
name: digest
description: Run the full Telegram news digest pipeline — collect posts from configured channels, deduplicate, summarize into a Telegram post with source links, generate a podcast-style audio with two voices via ElevenLabs, and send everything to a Telegram bot. Use this skill when the user says "digest", "дайджест", "run digest", "собери дайджест", or asks to collect/summarize Telegram channel news.
disable-model-invocation: true
allowed-tools: Bash, Read, Write
argument-hint: "[hours-back]"
---

Run the Telegram channels digest pipeline. Execute each step in order, stopping if any step fails.

## Step 1. Collect posts
```bash
cd ${CLAUDE_SKILL_DIR} && npx tsx src/telegram/collector.ts $ARGUMENTS 2>&1
```
If it fails — show the error and stop.

## Step 2. Deduplicate
```bash
cd ${CLAUDE_SKILL_DIR} && npx tsx src/dedup/deduplicator.ts 2>&1
```
The script prints how many posts remain after each dedup stage. If it fails — show the error and stop.

## Step 3. Check for new posts
Read `${CLAUDE_SKILL_DIR}/data/posts_unique.json`.

If the array is empty — tell the user "No new posts since last run" and stop here.

## Step 4. Get current date, period, and language
```bash
cd ${CLAUDE_SKILL_DIR} && \
  hour=$(date +%H) && \
  lang=$(grep -E '^DIGEST_LANGUAGE=' .env 2>/dev/null | cut -d= -f2 | tr -d ' "' || echo "ru") && \
  echo "lang=$lang hour=$hour"
```

Based on the output:
- Determine **period** from hour: < 15 → morning, ≥ 15 → evening
- Format **period label** and **date** in the target language. Examples:
  - `ru`: "Утро"/"Вечер", "5 марта 2026"
  - `en`: "Morning"/"Evening", "March 5, 2026"
  - `he`: "בוקר"/"ערב", "5 במרץ 2026"
  - Other languages — translate accordingly

Use `lang`, period label, and date in all text you generate in steps 5 and 6.

## Step 5. Write HTML summary

Save to `${CLAUDE_SKILL_DIR}/data/summary.html`.

**Write everything in the language from step 4 (`lang`).** This includes: headlines, descriptions, and the word "Источник" (use the translation for the target language — e.g. "Source" in English, "מקור" in Hebrew).

Rules for content:
- **Select at most 20 most significant and interesting news items.** If there are more unique posts, prioritize by: novelty, impact, specificity (concrete facts/numbers beat vague mentions), variety of topics. Drop redundant, minor, or overly similar items.
- Write each news item description **strictly from the post's `text` field** — no facts from your own knowledge, no additions
- Two posts about the same event with the same facts → merge into one entry (use the earliest `url`)
- Two posts about the same topic but with **different facts or numbers** → keep as separate entries
- Do not drop any post that contains a unique fact not covered elsewhere

Format (translate "Дайджест" and "Источник" to the target language):
```
<b>🗞 [Digest in target language]. [period label], [date]</b>

• <b>[headline]</b>
  [1-2 sentence description from post text only]
  <a href="[url]">[Source in target language]</a>
```

## Step 6. Write podcast script

Save to `${CLAUDE_SKILL_DIR}/data/summary_plain.txt`.

Write a podcast dialogue **in the language from step 4 (`lang`)** covering the news from the HTML summary.

First, pick two host names natural for the target language and write them down:
- **NAME_A** (male): the name host [A] goes by
- **NAME_B** (female): the name host [B] goes by

Name examples by language (pick culturally fitting names if not listed):
- `ru`: Алексей / Мария — `en`: Alex / Maria — `he`: אלכס / מריה — `ar`: أحمد / فاطمة — `de`: Alex / Marie — `fr`: Alex / Marie

**Critical name rule:** [A] is always NAME_A, [B] is always NAME_B — throughout the entire script.
- When [A] addresses [B] directly → use NAME_B
- When [B] addresses [A] directly → use NAME_A
- Never swap them. Never use NAME_A when speaking about or to [B], and vice versa.

Role:
- **[A]** — male host, introduces topics and key facts calmly and clearly
- **[B]** — female host, reacts with genuine curiosity, asks short follow-up questions, adds brief emotional commentary

Guidelines:
- Each line starts with `[A]` or `[B]` followed by the spoken text
- **Hosts address each other by name occasionally** (2–3 times total) — not on every line
- Natural, conversational speech — like two colleagues discussing the news over coffee
- **Never mention source channel names or URLs** — use neutral attribution phrases natural in the target language (e.g. "according to reports", "sources say", "it has become known")
- Vary pacing: mix short surprised/emotional reactions with longer explanatory passages — all in the target language
- Use natural topic transitions appropriate for the target language
- Cover **every** news item from the HTML summary — nothing skipped
- Group related items into thematic blocks and discuss them together rather than one by one — the podcast should feel like a real conversation, not a list
- Opening: greet listeners, mention period and date
- Closing: brief sign-off (5–10 seconds of speech)
- **No HTML, no URLs, no markdown** — pure spoken word only
- **Only facts from the posts** — no added context from your knowledge
- Aim for ~3–5 minutes of audio: roughly 400–600 words total

## Step 7. Generate audio
```bash
cd ${CLAUDE_SKILL_DIR} && npx tsx src/audio/elevenlabs.ts 2>&1
```
If it fails — show the error and stop.

## Step 8. Send to Telegram
```bash
cd ${CLAUDE_SKILL_DIR} && npx tsx src/bot/sender.ts 2>&1
```

## Done
Report to the user: how many unique posts were in `posts_unique.json`, and how many news items made it into the digest.
