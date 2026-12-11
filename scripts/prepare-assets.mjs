// Copies MediaPipe WASM files from node_modules into public/ so they are served locally,
// and checks that the hand landmarker model is present. No CDN is used at runtime.
import { cpSync, existsSync, mkdirSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(root, 'node_modules', '@mediapipe', 'tasks-vision', 'wasm');
const dest = join(root, 'public', 'mediapipe', 'wasm');
const model = join(root, 'public', 'models', 'hand_landmarker.task');

if (!existsSync(src)) {
  console.error('[assets] node_modules/@mediapipe/tasks-vision/wasm not found. Run npm install first.');
  process.exit(1);
}
mkdirSync(dest, { recursive: true });
for (const file of readdirSync(src)) cpSync(join(src, file), join(dest, file));
console.log(`[assets] MediaPipe WASM copied to public/mediapipe/wasm (${readdirSync(dest).length} files)`);

if (!existsSync(model)) {
  console.warn('[assets] public/models/hand_landmarker.task is missing. Run: npm run fetch-model');
}
