import type { HandLandmarker } from '@mediapipe/tasks-vision';

/**
 * Creates the MediaPipe Hand Landmarker from files served by this app
 * (public/mediapipe/wasm and public/models) — no CDN at runtime.
 * Frames are processed locally in WebAssembly / WebGL.
 */
export async function createHandLandmarker(): Promise<HandLandmarker> {
  const { FilesetResolver, HandLandmarker } = await import('@mediapipe/tasks-vision');
  const base = new URL(import.meta.env.BASE_URL, document.baseURI);
  const wasmPath = new URL('mediapipe/wasm', base).href;
  const modelPath = new URL('models/hand_landmarker.task', base).href;
  const fileset = await FilesetResolver.forVisionTasks(wasmPath);
  const options = (delegate: 'GPU' | 'CPU') => ({
    baseOptions: { modelAssetPath: modelPath, delegate },
    runningMode: 'VIDEO' as const,
    numHands: 1,
    minHandDetectionConfidence: 0.6,
    minHandPresenceConfidence: 0.6,
    minTrackingConfidence: 0.5,
  });
  try {
    return await HandLandmarker.createFromOptions(fileset, options('GPU'));
  } catch {
    return await HandLandmarker.createFromOptions(fileset, options('CPU'));
  }
}
