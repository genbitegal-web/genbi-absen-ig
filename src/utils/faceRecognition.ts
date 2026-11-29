import * as faceapi from '@vladmandic/face-api';

let modelsLoadPromise: Promise<void> | null = null;
let modelsReady = false;

export function areFaceModelsLoaded(): boolean {
  return modelsReady;
}

export async function loadFaceModels(): Promise<void> {
  if (modelsReady) return;
  if (!modelsLoadPromise) {
    modelsLoadPromise = (async () => {
      const MODEL_URL = '/models';
      await Promise.all([
        faceapi.nets.tinyFaceDetector.loadFromUri(MODEL_URL),
        faceapi.nets.faceLandmark68Net.loadFromUri(MODEL_URL),
        faceapi.nets.faceRecognitionNet.loadFromUri(MODEL_URL),
      ]);
      modelsReady = true;
    })().catch((err) => {
      modelsLoadPromise = null;
      throw err;
    });
  }
  return modelsLoadPromise;
}

export interface FaceAnalysisResult {
  status: 'NO_FACE' | 'MULTIPLE_FACES' | 'TOO_FAR' | 'NOT_FRONTAL' | 'LOW_QUALITY' | 'READY';
  message: string;
  score: number;
  ear: number;
  yawRatio: number;
  descriptor?: number[];
}

function euclideanPointDist(a: faceapi.Point, b: faceapi.Point): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.sqrt(dx * dx + dy * dy);
}

function computeEyeAspectRatio(eye: faceapi.Point[]): number {
  if (eye.length < 6) return 0.3;
  const v1 = euclideanPointDist(eye[1], eye[5]);
  const v2 = euclideanPointDist(eye[2], eye[4]);
  const h = euclideanPointDist(eye[0], eye[3]);
  if (h < 1e-3) return 0.3;
  return (v1 + v2) / (2.0 * h);
}

function getInputDimensions(input: HTMLVideoElement | HTMLCanvasElement | HTMLImageElement): { width: number; height: number } {
  if (input instanceof HTMLVideoElement) {
    return { width: input.videoWidth || 640, height: input.videoHeight || 480 };
  }
  if (input instanceof HTMLImageElement) {
    return { width: input.naturalWidth || input.width, height: input.naturalHeight || input.height };
  }
  return { width: input.width, height: input.height };
}

/**
 * Analyzes a video frame or captured canvas using self-hosted neural models
 * (TinyFaceDetector + 68 Landmarks + 128-D ResNet Face Recognition).
 */
export async function analyzeFaceFrame(
  input: HTMLVideoElement | HTMLCanvasElement | HTMLImageElement,
  withDescriptor: boolean = false
): Promise<FaceAnalysisResult> {
  await loadFaceModels();

  const { width, height } = getInputDimensions(input);
  if (width === 0 || height === 0) {
    return {
      status: 'NO_FACE',
      message: 'Menunggu feed kamera aktif...',
      score: 0,
      ear: 0.3,
      yawRatio: 0,
    };
  }

  const detectorOptions = new faceapi.TinyFaceDetectorOptions({
    inputSize: 320,
    scoreThreshold: 0.45,
  });

  if (withDescriptor) {
    const detections = await faceapi
      .detectAllFaces(input, detectorOptions)
      .withFaceLandmarks()
      .withFaceDescriptors();

    return evaluateDetections(detections, width, height, true);
  }

  const detections = await faceapi
    .detectAllFaces(input, detectorOptions)
    .withFaceLandmarks();

  return evaluateDetections(detections, width, height, false);
}

function evaluateDetections(
  detections: Array<{
    detection: faceapi.FaceDetection;
    landmarks: faceapi.FaceLandmarks68;
    descriptor?: Float32Array;
  }>,
  frameWidth: number,
  frameHeight: number,
  includeDescriptor: boolean
): FaceAnalysisResult {
  if (!detections || detections.length === 0) {
    return {
      status: 'NO_FACE',
      message: 'Wajah belum terdeteksi. Posisikan wajah di tengah bingkai dengan cahaya cukup.',
      score: 0,
      ear: 0.3,
      yawRatio: 0,
    };
  }

  if (detections.length > 1) {
    return {
      status: 'MULTIPLE_FACES',
      message: 'Terdeteksi lebih dari 1 wajah. Pastikan hanya Anda sendiri di depan kamera.',
      score: 0,
      ear: 0.3,
      yawRatio: 0,
    };
  }

  const det = detections[0];
  const score = det.detection.score;
  const box = det.detection.box;
  const minRatio = Math.min(box.width / frameWidth, box.height / frameHeight);

  const leftEye = det.landmarks.getLeftEye();
  const rightEye = det.landmarks.getRightEye();
  const nose = det.landmarks.getNose();

  const ear = (computeEyeAspectRatio(leftEye) + computeEyeAspectRatio(rightEye)) / 2;

  // Center of each eye
  const leftEyeCenter = leftEye.reduce(
    (acc, pt) => ({ x: acc.x + pt.x / leftEye.length, y: acc.y + pt.y / leftEye.length }),
    { x: 0, y: 0 }
  );
  const rightEyeCenter = rightEye.reduce(
    (acc, pt) => ({ x: acc.x + pt.x / rightEye.length, y: acc.y + pt.y / rightEye.length }),
    { x: 0, y: 0 }
  );
  const noseTip = nose[3] || nose[0];
  const distLeft = Math.abs(noseTip.x - leftEyeCenter.x);
  const distRight = Math.abs(rightEyeCenter.x - noseTip.x);
  const yawRatio = distLeft + distRight > 1 ? (distLeft - distRight) / (distLeft + distRight) : 0;

  if (score < 0.52) {
    return {
      status: 'LOW_QUALITY',
      message: 'Wajah kurang jelas. Tambahkan pencahayaan atau bersihkan lensa kamera.',
      score,
      ear,
      yawRatio,
    };
  }

  if (minRatio < 0.17) {
    return {
      status: 'TOO_FAR',
      message: 'Wajah terlalu jauh. Dekatkan wajah Anda ke kamera.',
      score,
      ear,
      yawRatio,
    };
  }

  if (Math.abs(yawRatio) > 0.38) {
    return {
      status: 'NOT_FRONTAL',
      message: 'Hadapkan wajah lurus menghadap kamera.',
      score,
      ear,
      yawRatio,
    };
  }

  const descriptor = includeDescriptor && det.descriptor ? Array.from(det.descriptor) : undefined;

  return {
    status: 'READY',
    message: 'Wajah terdeteksi jelas & siap diambil.',
    score,
    ear,
    yawRatio,
    descriptor,
  };
}

/**
 * Captures a frame from a <video> element into a bounded-size JPEG Data URL
 * and returns both the Data URL and an offscreen canvas for immediate descriptor extraction.
 */
export function captureBoundedVideoFrame(
  video: HTMLVideoElement,
  mirror: boolean,
  maxDim: number = 640,
  quality: number = 0.86
): { dataUrl: string; canvas: HTMLCanvasElement } | null {
  const rawW = video.videoWidth || 640;
  const rawH = video.videoHeight || 480;
  if (rawW === 0 || rawH === 0) return null;

  let width = rawW;
  let height = rawH;
  if (width > maxDim || height > maxDim) {
    if (width > height) {
      height = Math.round((height * maxDim) / width);
      width = maxDim;
    } else {
      width = Math.round((width * maxDim) / height);
      height = maxDim;
    }
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  if (mirror) {
    ctx.translate(width, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(video, 0, 0, width, height);

  return {
    dataUrl: canvas.toDataURL('image/jpeg', quality),
    canvas,
  };
}
