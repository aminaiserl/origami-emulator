// One-time download of the MediaPipe hand landmarker model into public/models.
// The app itself never downloads it at runtime; the file is served from the same origin.
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const URL_MODEL =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'public', 'models', 'hand_landmarker.task');
mkdirSync(dirname(out), { recursive: true });
const res = await fetch(URL_MODEL);
if (!res.ok) throw new Error(`Download failed: ${res.status}`);
writeFileSync(out, Buffer.from(await res.arrayBuffer()));
console.log(`[model] saved ${out}`);
