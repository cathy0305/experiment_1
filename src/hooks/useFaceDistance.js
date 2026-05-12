import { useCallback, useEffect, useRef, useState } from 'react';
import { FaceLandmarker, FilesetResolver } from '@mediapipe/tasks-vision';
import { MovingAverage } from '../utils/smoothing.js';
import { ipdToDistance, median, zoneFor } from '../utils/calibration.js';

const WASM_URL =
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/wasm';
const MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';

// FaceLandmarker outputs 478 points: 0..467 face mesh, 468..472 left iris,
// 473..477 right iris. Index 468 / 473 are the iris centers — closest proxy
// to actual pupil positions for inter-pupillary distance.
const LEFT_IRIS_CENTER = 468;
const RIGHT_IRIS_CENTER = 473;

const SMOOTHING_WINDOW = 10;
const FACE_LOST_GRACE_MS = 3000;
const CALIBRATION_DURATION_MS = 3000;

export function useFaceDistance() {
  const videoRef = useRef(null);
  const landmarkerRef = useRef(null);
  const streamRef = useRef(null);
  const rafRef = useRef(null);
  const smootherRef = useRef(new MovingAverage(SMOOTHING_WINDOW));
  const baselineRef = useRef(null);
  const lastSeenRef = useRef(0);
  const calibrationRef = useRef(null);

  const [state, setState] = useState({
    ready: false,
    error: null,
    faceDetected: false,
    ipdPx: 0,
    rawDistance: 0.5,
    smoothedDistance: 0.5,
    zone: 'NEUTRAL',
    baseline: null,
    fps: 0,
  });

  useEffect(() => {
    let cancelled = false;
    let lastFrameTime = 0;
    let frameCount = 0;
    let fpsAccum = 0;

    async function init() {
      try {
        const fileset = await FilesetResolver.forVisionTasks(WASM_URL);
        if (cancelled) return;

        const landmarker = await FaceLandmarker.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: MODEL_URL, delegate: 'GPU' },
          runningMode: 'VIDEO',
          numFaces: 1,
          outputFaceBlendshapes: false,
          outputFacialTransformationMatrixes: false,
        });
        if (cancelled) {
          landmarker.close();
          return;
        }
        landmarkerRef.current = landmarker;

        const stream = await navigator.mediaDevices.getUserMedia({
          video: { width: 1280, height: 720, frameRate: 30 },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;

        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          await video.play();
        }

        setState((s) => ({ ...s, ready: true }));
        loop();
      } catch (e) {
        if (!cancelled) {
          setState((s) => ({ ...s, error: e?.message ?? String(e) }));
        }
      }
    }

    function loop() {
      const tick = (now) => {
        rafRef.current = requestAnimationFrame(tick);

        const video = videoRef.current;
        const lm = landmarkerRef.current;
        if (!video || !lm || video.readyState < 2 || video.videoWidth === 0) {
          return;
        }

        const result = lm.detectForVideo(video, now);

        // FPS estimate
        if (lastFrameTime) {
          const delta = now - lastFrameTime;
          fpsAccum += delta;
          frameCount += 1;
          if (frameCount >= 15) {
            const fps = 1000 / (fpsAccum / frameCount);
            frameCount = 0;
            fpsAccum = 0;
            setState((s) => ({ ...s, fps }));
          }
        }
        lastFrameTime = now;

        const faces = result.faceLandmarks;
        if (faces && faces.length > 0) {
          // numFaces:1 — single face. If multiple, MediaPipe returns the most
          // confident; that's typically the largest/closest one.
          const lms = faces[0];
          const left = lms[LEFT_IRIS_CENTER];
          const right = lms[RIGHT_IRIS_CENTER];
          if (left && right) {
            const w = video.videoWidth;
            const h = video.videoHeight;
            const dx = (left.x - right.x) * w;
            const dy = (left.y - right.y) * h;
            const ipdPx = Math.sqrt(dx * dx + dy * dy);

            lastSeenRef.current = now;

            if (calibrationRef.current) {
              calibrationRef.current.samples.push(ipdPx);
            }

            const raw = ipdToDistance(ipdPx, baselineRef.current);
            const smoothed = smootherRef.current.add(raw);

            setState((s) => ({
              ...s,
              faceDetected: true,
              ipdPx,
              rawDistance: raw,
              smoothedDistance: smoothed,
              zone: zoneFor(smoothed),
            }));
          }
        } else {
          const elapsedSinceSeen = now - lastSeenRef.current;
          if (elapsedSinceSeen > FACE_LOST_GRACE_MS) {
            // Drift smoothed value back toward NEUTRAL (0.5) by feeding it in.
            const smoothed = smootherRef.current.add(0.5);
            setState((s) => ({
              ...s,
              faceDetected: false,
              smoothedDistance: smoothed,
              zone: zoneFor(smoothed),
            }));
          } else {
            setState((s) => (s.faceDetected ? { ...s, faceDetected: false } : s));
          }
        }
      };
      rafRef.current = requestAnimationFrame(tick);
    }

    init();

    return () => {
      cancelled = true;
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
      if (landmarkerRef.current) {
        landmarkerRef.current.close();
        landmarkerRef.current = null;
      }
    };
  }, []);

  const calibrate = useCallback(() => {
    return new Promise((resolve) => {
      calibrationRef.current = { samples: [], start: performance.now() };
      const check = () => {
        const c = calibrationRef.current;
        if (!c) return resolve(null);
        const elapsed = performance.now() - c.start;
        if (elapsed >= CALIBRATION_DURATION_MS) {
          const baseline = median(c.samples);
          calibrationRef.current = null;
          if (baseline) {
            baselineRef.current = baseline;
            smootherRef.current.reset();
            setState((s) => ({ ...s, baseline }));
          }
          resolve(baseline);
        } else {
          requestAnimationFrame(check);
        }
      };
      requestAnimationFrame(check);
    });
  }, []);

  const resetBaseline = useCallback(() => {
    baselineRef.current = null;
    smootherRef.current.reset();
    setState((s) => ({
      ...s,
      baseline: null,
      rawDistance: 0.5,
      smoothedDistance: 0.5,
      zone: 'NEUTRAL',
    }));
  }, []);

  return { videoRef, calibrate, resetBaseline, ...state };
}
