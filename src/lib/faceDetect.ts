/**
 * On-device face detection for the selfie check (Φ29). Frames stay on the
 * phone: the detector returns only a box and a few points per face.
 *
 * - The browser's own FaceDetector where it exists (no download).
 * - Otherwise MediaPipe's BlazeFace (Apache-2.0), self-hosted: the model is
 *   /models/blaze_face_short_range.tflite and the WebAssembly runtime is
 *   bundled with the app. Both load only when someone starts the check.
 */
import { yawFromKeypoints, type FaceSample } from './liveness';

export interface FaceDetectorAdapter {
  kind: 'native' | 'mediapipe';
  sample(video: HTMLVideoElement, t: number): Promise<FaceSample>;
  close(): void;
}

type NativeFace = {
  boundingBox: DOMRectReadOnly;
  landmarks?: { type: string; locations: { x: number; y: number }[] }[];
};
type NativeDetectorCtor = new (opts?: { fastMode?: boolean; maxDetectedFaces?: number }) => {
  detect(src: CanvasImageSource): Promise<NativeFace[]>;
};

function nativeAdapter(): FaceDetectorAdapter | null {
  const Native = (globalThis as unknown as { FaceDetector?: NativeDetectorCtor }).FaceDetector;
  if (!Native) return null;
  const detector = new Native({ fastMode: true, maxDetectedFaces: 3 });
  return {
    kind: 'native',
    async sample(video, t) {
      const faces = await detector.detect(video);
      const w = video.videoWidth || 1;
      if (faces.length !== 1) return { t, faces: faces.length };
      const f = faces[0];
      const eyes = f.landmarks?.filter((l) => l.type === 'eye').map((l) => l.locations[0]).filter(Boolean) ?? [];
      const nose = f.landmarks?.find((l) => l.type === 'nose')?.locations[0];
      const yaw = eyes.length >= 2 && nose ? yawFromKeypoints({ x: eyes[0].x / w }, { x: eyes[1].x / w }, { x: nose.x / w }) : undefined;
      return { t, faces: 1, width: f.boundingBox.width / w, yaw };
    },
    close() {
      /* nothing to free */
    },
  };
}

async function mediapipeAdapter(): Promise<FaceDetectorAdapter> {
  const [{ FaceDetector }, loader, binary] = await Promise.all([
    import('@mediapipe/tasks-vision'),
    import('@mediapipe/tasks-vision/vision_wasm_internal.js?url'),
    import('@mediapipe/tasks-vision/vision_wasm_internal.wasm?url'),
  ]);
  const detector = await FaceDetector.createFromOptions(
    { wasmLoaderPath: loader.default, wasmBinaryPath: binary.default },
    {
      baseOptions: { modelAssetPath: '/models/blaze_face_short_range.tflite', delegate: 'CPU' },
      runningMode: 'VIDEO',
      minDetectionConfidence: 0.6,
    },
  );
  return {
    kind: 'mediapipe',
    async sample(video, t) {
      const { detections } = detector.detectForVideo(video, t);
      if (detections.length !== 1) return { t, faces: detections.length };
      const d = detections[0];
      const w = video.videoWidth || 1;
      // BlazeFace keypoints: right eye, left eye, nose tip, mouth, right ear, left ear (normalized).
      const [eyeA, eyeB, nose] = d.keypoints;
      return {
        t,
        faces: 1,
        width: (d.boundingBox?.width ?? 0) / w,
        yaw: eyeA && eyeB && nose ? yawFromKeypoints(eyeA, eyeB, nose) : undefined,
      };
    },
    close() {
      detector.close();
    },
  };
}

/** The best detector this browser can run, or null if none could load (offline, very old browser). */
export async function createFaceDetector(): Promise<FaceDetectorAdapter | null> {
  try {
    const native = nativeAdapter();
    if (native) return native;
  } catch {
    /* fall through to the bundled model */
  }
  try {
    return await mediapipeAdapter();
  } catch {
    return null;
  }
}
