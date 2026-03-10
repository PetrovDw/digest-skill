import assert from "node:assert/strict";

import { parseDialogue } from "../src/audio/elevenlabs.ts";
import { splitIntoChunks } from "../src/bot/sender.ts";

const dialogue = parseDialogue("[A] Hello\n[B] Hi there\n[A] Bye");
assert.deepEqual(dialogue, [
  { speaker: "A", text: "Hello" },
  { speaker: "B", text: "Hi there" },
  { speaker: "A", text: "Bye" },
]);

const chunks = splitIntoChunks("Header\n• One\n• Two\n• Three", 16);
assert.deepEqual(chunks, ["Header\n• One", "• Two\n• Three"]);

console.log("Smoke tests passed");
