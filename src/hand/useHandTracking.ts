import { useCallback, useEffect, useRef, useState } from 'react';
import type { HandLandmarker } from '@mediapipe/tasks-vision';
import { CameraError, openCamera, stopStream } from './camera';
import { GestureInterpreter, type GestureSample } from './gesture';
import { createHandLandmarker } from './landmarker';

export type CameraStatus =
  | 'off'
  | 'requesting'
  | 'loading'
  | 'denied'
  | 'unavailable'
  | 'busy'
  | 'insecure'
  | 'unsupported'
  | 'model-error'
  | 'no-hand'
  | 'hand';

export const ACTIVE_STATUSES: CameraStatus[] = ['requesting', 'loading', 'no-hand', 'hand'];

export interface HandTracking {
  status: CameraStatus;
  pinching: boolean;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  start: () => Promise<void>;
  stop: () => void;
}

/**
 * Camera + MediaPipe loop. Landmarks are converted to a pointer sample on the fly and
 * passed to `onSample`; nothing is stored or sent anywhere.
 */
export function useHandTracking(
  onSample: (s: GestureSample) => void,
  createLandmarker: () => Promise<HandLandmarker> = createHandLandmarker,
): HandTracking {
  const [status, setStatus] = useState<CameraStatus>('off');
  const [pinching, setPinching] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const landmarkerRef = useRef<HandLandmarker | null>(null);
  const rafRef = useRef<number | null>(null);
  const sessionRef = useRef(0);
  const interpreter = useRef(new GestureInterpreter());
  const onSampleRef = useRef(onSample);
  const statusRef = useRef<CameraStatus>('off');
  const pinchRef = useRef(false);
  onSampleRef.current = onSample;

  const setStatusOnce = (s: CameraStatus) => {
    if (statusRef.current !== s) {
      statusRef.current = s;
      setStatus(s);
    }
  };

  const halt = useCallback(() => {
    sessionRef.current++;
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
    stopStream(streamRef.current);
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    const wasPinching = pinchRef.current;
    interpreter.current.reset();
    pinchRef.current = false;
    setPinching(false);
    onSampleRef.current({ present: false, x: 0.5, y: 0.5, pinching: false, ratio: 1, lost: wasPinching });
  }, []);

  const stop = useCallback(() => {
    halt();
    setStatusOnce('off');
  }, [halt]);

  const start = useCallback(async () => {
    halt();
    const session = sessionRef.current;
    setStatusOnce('requesting');
    let stream: MediaStream;
    try {
      stream = await openCamera();
    } catch (e) {
      if (session !== sessionRef.current) return;
      setStatusOnce(e instanceof CameraError ? e.kind : 'unavailable');
      return;
    }
    if (session !== sessionRef.current) {
      stopStream(stream);
      return;
    }
    streamRef.current = stream;
    const video = videoRef.current;
    if (video) {
      video.srcObject = stream;
      try {
        await video.play();
      } catch {
        /* autoplay of a muted inline video normally succeeds; detection loop will wait */
      }
    }

    setStatusOnce('loading');
    try {
      landmarkerRef.current ??= await createLandmarker();
    } catch {
      if (session !== sessionRef.current) return;
      halt();
      setStatusOnce('model-error');
      return;
    }
    if (session !== sessionRef.current) return;
    setStatusOnce('no-hand');

    let lastVideoTime = -1;
    const loop = () => {
      if (session !== sessionRef.current) return;
      rafRef.current = requestAnimationFrame(loop);
      const v = videoRef.current;
      const lm = landmarkerRef.current;
      if (!v || !lm || v.readyState < 2 || v.currentTime === lastVideoTime) return;
      lastVideoTime = v.currentTime;
      const now = performance.now();
      let landmarks = null;
      try {
        landmarks = lm.detectForVideo(v, now).landmarks[0] ?? null;
      } catch {
        halt();
        setStatusOnce('model-error');
        return;
      }
      const sample = interpreter.current.update(landmarks, now);
      onSampleRef.current(v.videoWidth > 0 && v.videoHeight > 0 ? { ...sample, frameAspect: v.videoWidth / v.videoHeight } : sample);
      setStatusOnce(sample.present ? 'hand' : 'no-hand');
      if (pinchRef.current !== sample.pinching) {
        pinchRef.current = sample.pinching;
        setPinching(sample.pinching);
      }
    };
    loop();
  }, [halt, createLandmarker]);

  useEffect(() => () => halt(), [halt]);

  return { status, pinching, videoRef, start, stop };
}
