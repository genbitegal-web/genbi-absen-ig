import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  Camera,
  MapPin,
  RefreshCw,
  AlertCircle,
  ShieldCheck,
  ShieldAlert,
  ExternalLink,
  X,
  RotateCcw,
  Check,
  Building,
  Eye,
  Lock,
  CheckCircle,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { StudentTask } from '../types';
import { getCurrentGeoLocation, getCampusFallbackLocation, GeoLocationResult } from '../utils/geoHelper';
import {
  analyzeFaceFrame,
  captureBoundedVideoFrame,
  FaceAnalysisResult,
  loadFaceModels,
} from '../utils/faceRecognition';

interface AttendanceVerificationModalProps {
  isOpen: boolean;
  task: StudentTask | null;
  onClose: () => void;
  onSuccess: () => void;
  showToast: (msg: string, type?: 'success' | 'error') => void;
  onRequestFaceEnroll?: () => void;
}

export function AttendanceVerificationModal({
  isOpen,
  task,
  onClose,
  onSuccess,
  showToast,
  onRequestFaceEnroll,
}: AttendanceVerificationModalProps) {
  const { token, user } = useAuth();

  // Face capture state
  const [capturedFace, setCapturedFace] = useState<string | null>(null);
  const [capturedDescriptor, setCapturedDescriptor] = useState<number[] | null>(null);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [isPermissionDenied, setIsPermissionDenied] = useState(false);
  const [isCameraReady, setIsCameraReady] = useState(false);
  const [isExtracting, setIsExtracting] = useState(false);

  // Self-hosted face recognition & liveness state
  const [modelsLoaded, setModelsLoaded] = useState(false);
  const [modelsLoading, setModelsLoading] = useState(false);
  const [faceAnalysis, setFaceAnalysis] = useState<FaceAnalysisResult | null>(null);
  const [livenessVerified, setLivenessVerified] = useState(false);

  // Biometric verification state & feedback
  const [verificationError, setVerificationError] = useState<{
    message: string;
    similarityScore?: number;
    reason?: string;
    needFaceEnroll?: boolean;
  } | null>(null);
  const [verifyingStatus, setVerifyingStatus] = useState<string | null>(null);

  // Geolocation state
  const [geoData, setGeoData] = useState<GeoLocationResult | null>(null);
  const [isLocating, setIsLocating] = useState(false);
  const [geoError, setGeoError] = useState<string | null>(null);

  // Submission state
  const [agreed, setAgreed] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const baselineEarRef = useRef<number | null>(null);
  const minYawRef = useRef<number | null>(null);
  const maxYawRef = useRef<number | null>(null);

  const isInIframe = typeof window !== 'undefined' && window.self !== window.top;

  const resetLiveness = useCallback(() => {
    baselineEarRef.current = null;
    minYawRef.current = null;
    maxYawRef.current = null;
    setLivenessVerified(false);
    setFaceAnalysis(null);
  }, []);

  // Stop camera tracks cleanly via ref
  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setIsCameraReady(false);
  }, []);

  // Start live camera (gallery upload is intentionally disabled to prevent spoofing)
  const startCamera = useCallback(async () => {
    setCameraError(null);
    setIsPermissionDenied(false);
    setIsCameraReady(false);
    resetLiveness();

    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError(
        'Browser Anda tidak mendukung akses kamera langsung. Gunakan browser modern (Chrome/Safari) melalui HTTPS.'
      );
      setIsPermissionDenied(true);
      return;
    }

    try {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }

      let mediaStream: MediaStream | null = null;
      try {
        mediaStream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: 'user' },
            width: { ideal: 640 },
            height: { ideal: 480 },
          },
          audio: false,
        });
      } catch (err1: any) {
        if (
          err1?.name === 'NotAllowedError' ||
          err1?.name === 'PermissionDeniedError' ||
          (err1?.message && err1.message.toLowerCase().includes('denied'))
        ) {
          throw err1;
        }

        try {
          mediaStream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: { ideal: 'user' } },
            audio: false,
          });
        } catch (err2: any) {
          if (
            err2?.name === 'NotAllowedError' ||
            err2?.name === 'PermissionDeniedError' ||
            (err2?.message && err2.message.toLowerCase().includes('denied'))
          ) {
            throw err2;
          }

          mediaStream = await navigator.mediaDevices.getUserMedia({
            video: true,
            audio: false,
          });
        }
      }

      streamRef.current = mediaStream;
      if (videoRef.current) {
        videoRef.current.srcObject = mediaStream;
        videoRef.current.play().catch(() => {});
      }
    } catch (err: any) {
      console.warn('Attendance camera access unavailable:', err?.name, err?.message);
      if (
        err?.name === 'NotAllowedError' ||
        err?.name === 'PermissionDeniedError' ||
        (err?.message && err.message.toLowerCase().includes('denied'))
      ) {
        setIsPermissionDenied(true);
        setCameraError('Izin akses kamera ditolak oleh browser.');
      } else {
        setCameraError(
          'Kamera tidak dapat dibuka: ' +
            (err?.message || 'Coba periksa izin kamera pada browser Anda.')
        );
      }
    }
  }, [resetLiveness]);

  // Fetch GPS location
  const fetchLocation = useCallback(async () => {
    setIsLocating(true);
    setGeoError(null);
    try {
      const result = await getCurrentGeoLocation();
      setGeoData(result);
    } catch (err: any) {
      console.warn('Geolocation detection unavailable:', err?.message);
      setGeoError(err.message || 'Gagal mendeteksi lokasi GPS.');
    } finally {
      setIsLocating(false);
    }
  }, []);

  const handleUseCampusLocation = () => {
    const campusFallback = getCampusFallbackLocation(user?.campus || 'Kampus Utama');
    setGeoData(campusFallback);
    setGeoError(null);
  };

  // Modal lifecycle
  useEffect(() => {
    let cancelled = false;

    if (isOpen) {
      setCapturedFace(null);
      setCapturedDescriptor(null);
      setVerificationError(null);
      setCameraError(null);
      setIsPermissionDenied(false);
      setGeoError(null);
      resetLiveness();

      setModelsLoading(true);
      loadFaceModels()
        .then(() => {
          if (!cancelled) {
            setModelsLoaded(true);
            setModelsLoading(false);
          }
        })
        .catch((err) => {
          console.error('Failed to load face models:', err);
          if (!cancelled) {
            setModelsLoading(false);
            setCameraError('Gagal memuat model pengenalan wajah lokal. Coba muat ulang halaman.');
          }
        });

      startCamera();
      fetchLocation();
    } else {
      stopCamera();
      resetLiveness();
    }

    return () => {
      cancelled = true;
      stopCamera();
    };
  }, [isOpen]);

  // Continuous live detection & liveness check
  useEffect(() => {
    if (!isOpen || !isCameraReady || !modelsLoaded || capturedFace) {
      return;
    }

    let cancelled = false;
    let timerId: number | undefined;

    const runLoop = async () => {
      if (cancelled || !videoRef.current || videoRef.current.readyState < 2) {
        if (!cancelled) {
          timerId = window.setTimeout(runLoop, 200);
        }
        return;
      }

      try {
        const result = await analyzeFaceFrame(videoRef.current, false);
        if (cancelled) return;
        setFaceAnalysis(result);

        if (result.status === 'READY') {
          if (baselineEarRef.current === null) {
            baselineEarRef.current = result.ear;
          } else {
            baselineEarRef.current = Math.max(baselineEarRef.current * 0.985, result.ear);
          }

          if (minYawRef.current === null || result.yawRatio < minYawRef.current) {
            minYawRef.current = result.yawRatio;
          }
          if (maxYawRef.current === null || result.yawRatio > maxYawRef.current) {
            maxYawRef.current = result.yawRatio;
          }

          const blinkDetected =
            baselineEarRef.current > 0.22 && result.ear < baselineEarRef.current * 0.8;
          const headMoved =
            minYawRef.current !== null &&
            maxYawRef.current !== null &&
            maxYawRef.current - minYawRef.current >= 0.055;

          if (blinkDetected || headMoved) {
            setLivenessVerified(true);
          }
        }
      } catch {
        // Ignore transient frame errors
      }

      if (!cancelled) {
        timerId = window.setTimeout(runLoop, 180);
      }
    };

    timerId = window.setTimeout(runLoop, 180);

    return () => {
      cancelled = true;
      if (timerId !== undefined) window.clearTimeout(timerId);
    };
  }, [isOpen, isCameraReady, modelsLoaded, capturedFace]);

  const handleCaptureSnapshot = async () => {
    if (!videoRef.current || isExtracting) return;
    setCameraError(null);
    setVerificationError(null);
    setIsExtracting(true);

    try {
      const captured = captureBoundedVideoFrame(videoRef.current, true, 640, 0.85);
      if (!captured) {
        setCameraError('Gagal menangkap gambar dari kamera. Coba lagi.');
        return;
      }

      const analysis = await analyzeFaceFrame(captured.canvas, true);
      if (analysis.status !== 'READY' || !analysis.descriptor || analysis.descriptor.length !== 128) {
        setCameraError(
          analysis.message || 'Wajah tidak terdeteksi jelas saat selfie diambil. Silakan posisikan ulang.'
        );
        return;
      }

      setCapturedFace(captured.dataUrl);
      setCapturedDescriptor(analysis.descriptor);
      setVerificationError(null);
      stopCamera();
    } catch (err: any) {
      setCameraError(err?.message || 'Gagal mengekstrak biometrik wajah.');
    } finally {
      setIsExtracting(false);
    }
  };

  const handleRetakeSnapshot = () => {
    setCapturedFace(null);
    setCapturedDescriptor(null);
    setVerificationError(null);
    setCameraError(null);
    setIsPermissionDenied(false);
    resetLiveness();
    startCamera();
  };

  const handleSubmitAttendance = async () => {
    if (!task) return;
    if (!capturedFace || !capturedDescriptor) {
      showToast('Harap ambil foto selfie Face ID langsung terlebih dahulu sebelum submit.', 'error');
      return;
    }
    if (!geoData) {
      showToast('Lokasi belum terdeteksi. Silakan aktifkan GPS atau pilih Lokasi Kampus.', 'error');
      return;
    }
    if (!agreed) {
      showToast('Harap centang persetujuan keabsahan data presensi.', 'error');
      return;
    }

    setIsSubmitting(true);
    setVerificationError(null);
    setVerifyingStatus('Memverifikasi biometrik kecocokan wajah...');
    try {
      const res = await fetch(`/api/student/tasks/${task.id}/finalize`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          faceImageBase64: capturedFace,
          faceDescriptor: capturedDescriptor,
          latitude: geoData.latitude,
          longitude: geoData.longitude,
          locationName: geoData.locationName,
          accuracy: geoData.accuracy,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        if (data.verificationFailed) {
          setVerificationError({
            message: data.error,
            similarityScore: data.similarityScore,
            reason: data.reason,
            needFaceEnroll: data.needFaceEnroll,
          });
          showToast(data.error || 'Verifikasi Wajah Gagal!', 'error');
          return;
        } else if (data.needFaceEnroll) {
          setVerificationError({
            message: data.error,
            needFaceEnroll: true,
          });
          showToast(data.error, 'error');
          return;
        }
        throw new Error(data.error || 'Gagal mengirim presensi');
      }

      showToast(
        data.message || 'Presensi & bukti tugas berhasil disubmit dengan Face ID dan Lokasi!',
        'success'
      );
      onSuccess();
      onClose();
    } catch (err: any) {
      console.warn('Finalize error:', err?.message || err);
      showToast(err.message || 'Terjadi kesalahan saat mengirim presensi', 'error');
    } finally {
      setIsSubmitting(false);
      setVerifyingStatus(null);
    }
  };

  if (!isOpen || !task) return null;

  const canCapture =
    isCameraReady &&
    modelsLoaded &&
    !isExtracting &&
    faceAnalysis?.status === 'READY' &&
    livenessVerified;

  const ovalBorderClass = !isCameraReady || !modelsLoaded
    ? 'border-blue-400/60'
    : faceAnalysis?.status === 'READY' && livenessVerified
    ? 'border-emerald-400 shadow-[0_0_20px_rgba(16,185,129,0.45)]'
    : faceAnalysis?.status === 'READY'
    ? 'border-amber-400 shadow-[0_0_16px_rgba(245,158,11,0.35)]'
    : 'border-red-400/70';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md animate-fade-in overflow-y-auto">
      <div
        className="bg-zinc-900 border border-zinc-700 rounded-2xl max-w-xl w-full max-h-[92vh] overflow-hidden flex flex-col shadow-2xl my-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-zinc-800 bg-zinc-950 flex justify-between items-center shrink-0">
          <div className="flex items-center space-x-3">
            <div className="p-2 bg-gradient-to-br from-blue-500/20 to-indigo-500/20 border border-blue-500/30 rounded-xl text-blue-400">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-zinc-100 flex items-center gap-1.5">
                Verifikasi Presensi & Lokasi
              </h3>
              <p className="text-xs text-zinc-400 line-clamp-1">{task.title}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-zinc-400 hover:text-white hover:bg-zinc-800 rounded-lg transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Scrollable Body */}
        <div className="p-6 overflow-y-auto space-y-5 flex-1">
          {/* STEP 1: Face ID Verification */}
          <div className="bg-zinc-950/70 border border-zinc-800 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="w-5 h-5 rounded-full bg-blue-600 text-white text-[11px] font-bold flex items-center justify-center">
                  1
                </span>
                <h4 className="text-sm font-semibold text-zinc-200">
                  Verifikasi Wajah Langsung (Face ID)
                </h4>
              </div>
              {capturedFace ? (
                <span className="inline-flex items-center text-[11px] font-semibold text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-2 py-0.5 rounded-full">
                  <Check className="w-3 h-3 mr-1" /> Wajah Terambil
                </span>
              ) : (
                <span className="text-[11px] text-amber-400 font-medium animate-pulse">
                  Kamera Langsung Wajib
                </span>
              )}
            </div>

            {/* Registered Face Master Reference Card */}
            {user?.facePhotoUrl ? (
              <div className="flex items-center justify-between p-2.5 bg-zinc-900/80 border border-zinc-800 rounded-lg text-xs">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-full overflow-hidden bg-black border border-blue-500/40 shrink-0">
                    <img
                      src={user.facePhotoUrl}
                      alt="Foto Profil Terdaftar"
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div>
                    <span className="font-semibold text-zinc-200 block text-xs">
                      Foto Wajah Profil Terdaftar
                    </span>
                    <span className="text-[11px] text-zinc-400">
                      Kedipkan mata atau gerakkan wajah sedikit di depan kamera langsung
                    </span>
                  </div>
                </div>
                <span className="text-[10px] font-bold text-blue-400 bg-blue-500/10 border border-blue-500/20 px-2 py-0.5 rounded-full shrink-0">
                  Face ID Terdaftar
                </span>
              </div>
            ) : (
              <div className="p-2.5 bg-amber-950/40 border border-amber-600/40 rounded-lg flex items-center justify-between text-xs text-amber-200">
                <div className="flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-amber-400 shrink-0" />
                  <span>Anda belum mendaftarkan wajah (Face ID).</span>
                </div>
                {onRequestFaceEnroll && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onRequestFaceEnroll();
                    }}
                    className="text-[11px] font-bold text-white bg-amber-600 hover:bg-amber-500 px-2.5 py-1 rounded-md cursor-pointer"
                  >
                    Daftar Wajah
                  </button>
                )}
              </div>
            )}

            {/* Inline camera warning if capture validation rejected */}
            {!capturedFace && cameraError && !isPermissionDenied && (
              <div className="p-2.5 bg-amber-950/40 border border-amber-800/50 rounded-lg text-xs text-amber-300 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-amber-400 shrink-0" />
                  <span>{cameraError}</span>
                </div>
                {!isCameraReady && (
                  <button
                    type="button"
                    onClick={startCamera}
                    className="px-2.5 py-1 bg-amber-600 hover:bg-amber-500 text-white rounded text-[11px] font-semibold shrink-0 cursor-pointer"
                  >
                    Coba Lagi
                  </button>
                )}
              </div>
            )}

            {/* Camera Viewport */}
            <div className="relative aspect-video max-h-60 w-full mx-auto rounded-xl overflow-hidden bg-black border border-zinc-800 flex items-center justify-center">
              {capturedFace ? (
                <div className="relative w-full h-full">
                  <img
                    src={capturedFace}
                    alt="Selfie Presensi"
                    className="w-full h-full object-cover"
                  />
                  {isSubmitting ? (
                    <div className="absolute inset-0 bg-black/80 backdrop-blur-xs flex flex-col items-center justify-center text-center p-3 text-white gap-2">
                      <div className="relative p-2 bg-blue-500/20 rounded-full border border-blue-500/40">
                        <Camera className="w-8 h-8 text-blue-400 animate-pulse" />
                      </div>
                      <p className="text-xs font-bold text-blue-200">
                        Memverifikasi Biometrik Wajah...
                      </p>
                      <p className="text-[11px] text-zinc-300">
                        Mencocokkan struktur wajah dengan data Face ID terdaftar
                      </p>
                    </div>
                  ) : (
                    <div className="absolute bottom-2 right-2">
                      <button
                        type="button"
                        onClick={handleRetakeSnapshot}
                        className="px-2.5 py-1 bg-black/75 hover:bg-black/95 text-zinc-200 text-xs rounded-md border border-white/20 transition-all flex items-center gap-1 cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" /> Ambil Ulang
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <>
                  <video
                    ref={videoRef}
                    autoPlay
                    playsInline
                    muted
                    onLoadedMetadata={() => {
                      setIsCameraReady(true);
                      videoRef.current?.play().catch(() => {});
                    }}
                    className={`w-full h-full object-cover scale-x-[-1] transition-opacity duration-300 ${
                      isCameraReady ? 'opacity-100' : 'opacity-0'
                    }`}
                  />

                  {(!isCameraReady || modelsLoading) && !isPermissionDenied && !cameraError && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center text-zinc-400 gap-1.5 bg-black/60">
                      <RefreshCw className="w-5 h-5 animate-spin text-blue-400" />
                      <span className="text-xs">
                        {modelsLoading ? 'Memuat model wajah lokal...' : 'Menyiapkan kamera...'}
                      </span>
                    </div>
                  )}

                  {isPermissionDenied && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center text-center p-4 bg-zinc-950/95 text-zinc-300 text-xs gap-2.5">
                      <Lock className="w-6 h-6 text-amber-400" />
                      <p className="font-semibold text-zinc-100">
                        Kamera Langsung Diperlukan untuk Presensi
                      </p>
                      <p className="text-[11px] text-zinc-400 max-w-xs">
                        Aktifkan izin kamera pada ikon gembok di address bar browser, lalu coba lagi.
                      </p>
                      <div className="flex flex-wrap justify-center gap-2">
                        <button
                          type="button"
                          onClick={startCamera}
                          className="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-500 rounded-lg text-xs font-semibold text-white cursor-pointer"
                        >
                          Izinkan & Aktifkan Kamera
                        </button>
                        {isInIframe && (
                          <a
                            href={typeof window !== 'undefined' ? window.location.href : '#'}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="px-3.5 py-1.5 bg-zinc-800 hover:bg-zinc-700 rounded-lg text-xs text-blue-300 border border-zinc-700 inline-flex items-center gap-1"
                          >
                            <ExternalLink className="w-3 h-3" /> Buka di Tab Baru
                          </a>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Face Guide oval */}
                  {!isPermissionDenied && (
                    <div className="absolute inset-0 pointer-events-none flex items-center justify-center pb-8">
                      <div
                        className={`w-32 h-40 border-2 border-dashed rounded-[50%] transition-all duration-200 ${ovalBorderClass}`}
                      ></div>
                    </div>
                  )}

                  {/* Live Detection HUD + Capture Action */}
                  {isCameraReady && !isPermissionDenied && (
                    <div className="absolute bottom-2 inset-x-2 flex flex-col items-center gap-1.5">
                      {modelsLoaded && (
                        <div
                          className={`px-2.5 py-1 rounded-md backdrop-blur-md text-[11px] font-medium flex items-center gap-1.5 border ${
                            faceAnalysis?.status === 'READY' && livenessVerified
                              ? 'bg-emerald-950/85 border-emerald-500/50 text-emerald-300'
                              : faceAnalysis?.status === 'READY'
                              ? 'bg-amber-950/85 border-amber-500/50 text-amber-200'
                              : 'bg-black/80 border-zinc-700 text-zinc-200'
                          }`}
                        >
                          {faceAnalysis?.status === 'READY' && livenessVerified ? (
                            <>
                              <CheckCircle className="w-3 h-3 text-emerald-400 shrink-0" />
                              <span>Wajah aktif & siap difoto</span>
                            </>
                          ) : faceAnalysis?.status === 'READY' ? (
                            <>
                              <Eye className="w-3 h-3 text-amber-400 shrink-0 animate-pulse" />
                              <span>Kedipkan mata atau gerakkan wajah sedikit...</span>
                            </>
                          ) : (
                            <>
                              <AlertCircle className="w-3 h-3 text-blue-400 shrink-0" />
                              <span>{faceAnalysis?.message || 'Mendeteksi wajah...'}</span>
                            </>
                          )}
                        </div>
                      )}

                      <button
                        type="button"
                        onClick={handleCaptureSnapshot}
                        disabled={!canCapture}
                        className="px-4 py-1.5 bg-blue-600 hover:bg-blue-500 disabled:bg-zinc-800 disabled:text-zinc-400 text-white rounded-lg text-xs font-semibold shadow-lg shadow-blue-600/40 flex items-center gap-1.5 cursor-pointer disabled:cursor-not-allowed transition-colors"
                      >
                        {isExtracting ? (
                          <>
                            <RefreshCw className="w-3.5 h-3.5 animate-spin" /> Memproses...
                          </>
                        ) : (
                          <>
                            <Camera className="w-3.5 h-3.5" />
                            {canCapture ? 'Ambil Foto Selfie' : 'Menunggu Deteksi & Kedipan...'}
                          </>
                        )}
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Biometric Verification Failure Notification Card */}
            {verificationError && (
              <div className="bg-gradient-to-r from-red-950/80 via-zinc-950 to-zinc-900 border border-red-500/70 rounded-xl p-4 space-y-3 animate-fade-in shadow-xl">
                <div className="flex items-start gap-3">
                  <div className="p-2 bg-red-500/20 border border-red-500/30 rounded-lg text-red-400 shrink-0 mt-0.5">
                    <ShieldAlert className="w-5 h-5" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <h5 className="text-sm font-bold text-red-200 flex items-center gap-1.5">
                        Verifikasi Wajah Gagal (Ditolak)
                      </h5>
                      {verificationError.similarityScore !== undefined && (
                        <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-red-500/20 text-red-300 border border-red-500/30">
                          Kemiripan: {verificationError.similarityScore}% (Syarat: ≥ 75%)
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-red-300/90 mt-1.5 leading-relaxed">
                      {verificationError.message}
                    </p>

                    {verificationError.similarityScore !== undefined && (
                      <div className="mt-3 space-y-1">
                        <div className="flex justify-between text-[10px] text-zinc-400">
                          <span>Skor Anda: {verificationError.similarityScore}%</span>
                          <span>Batas Minimal: 75%</span>
                        </div>
                        <div className="w-full bg-zinc-800 rounded-full h-2 overflow-hidden border border-zinc-700">
                          <div
                            className={`h-full transition-all duration-500 ${
                              verificationError.similarityScore >= 75
                                ? 'bg-emerald-500'
                                : 'bg-red-500'
                            }`}
                            style={{
                              width: `${Math.min(100, Math.max(5, verificationError.similarityScore))}%`,
                            }}
                          />
                        </div>
                      </div>
                    )}

                    <div className="mt-3.5 flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={handleRetakeSnapshot}
                        className="px-3.5 py-1.5 bg-red-600 hover:bg-red-500 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer shadow-md shadow-red-900/40"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        Ambil Ulang Foto Selfie
                      </button>
                      {verificationError.needFaceEnroll && onRequestFaceEnroll && (
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onRequestFaceEnroll();
                          }}
                          className="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer shadow-md shadow-blue-900/40"
                        >
                          <Camera className="w-3.5 h-3.5" />
                          Daftarkan Wajah Sekarang
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* STEP 2: Geolocation GPS Detection */}
          <div className="bg-zinc-950/70 border border-zinc-800 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="w-5 h-5 rounded-full bg-blue-600 text-white text-[11px] font-bold flex items-center justify-center">
                  2
                </span>
                <h4 className="text-sm font-semibold text-zinc-200">
                  Lokasi Presensi (GPS)
                </h4>
              </div>
              <button
                type="button"
                onClick={fetchLocation}
                disabled={isLocating}
                className="text-[11px] text-blue-400 hover:text-blue-300 inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3 h-3 ${isLocating ? 'animate-spin' : ''}`} />
                {isLocating ? 'Mendeteksi...' : 'Perbarui Lokasi'}
              </button>
            </div>

            {isLocating ? (
              <div className="p-3 bg-zinc-900/60 border border-zinc-800 rounded-lg flex items-center gap-3 text-xs text-zinc-300">
                <RefreshCw className="w-4 h-4 animate-spin text-blue-400 shrink-0" />
                <span>Sedang mengunci koordinat GPS perangkat Anda...</span>
              </div>
            ) : geoData ? (
              <div className="p-3 bg-emerald-950/20 border border-emerald-900/30 rounded-lg space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2">
                    <MapPin className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    <div>
                      <p className="text-xs font-semibold text-zinc-100">
                        {geoData.locationName}
                      </p>
                      <p className="text-[11px] text-zinc-400 mt-0.5">
                        {geoData.latitude.toFixed(6)}, {geoData.longitude.toFixed(6)}
                      </p>
                    </div>
                  </div>
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 font-medium shrink-0">
                    Akurasi ±{Math.round(geoData.accuracy)}m
                  </span>
                </div>

                <div className="pt-1 flex items-center justify-between border-t border-emerald-950/40 text-[11px]">
                  <span className="text-zinc-400">Status Koordinat:</span>
                  <a
                    href={geoData.mapsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center text-blue-400 hover:text-blue-300 font-medium"
                  >
                    Buka di Google Maps
                    <ExternalLink className="w-3 h-3 ml-1" />
                  </a>
                </div>
              </div>
            ) : (
              <div className="p-3 bg-zinc-900/60 border border-zinc-800 rounded-lg space-y-2.5">
                <div className="flex items-start gap-2 text-xs text-amber-300">
                  <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  <span>
                    {geoError || 'GPS belum terdeteksi. Izinkan akses lokasi atau gunakan lokasi kampus.'}
                  </span>
                </div>
                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    onClick={fetchLocation}
                    className="px-3 py-1 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border border-zinc-700 rounded text-xs font-medium cursor-pointer"
                  >
                    Coba Deteksi Ulang
                  </button>
                  <button
                    type="button"
                    onClick={handleUseCampusLocation}
                    className="px-3 py-1 bg-blue-600/20 hover:bg-blue-600/30 text-blue-300 border border-blue-500/30 rounded text-xs font-medium flex items-center gap-1 cursor-pointer"
                  >
                    <Building className="w-3 h-3" /> Gunakan Lokasi {user?.campus || 'Kampus'}
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Statement Checkbox */}
          <label className="flex items-start gap-2.5 p-3 bg-zinc-950/50 border border-zinc-800 rounded-xl cursor-pointer hover:bg-zinc-950/70 transition-colors">
            <input
              type="checkbox"
              checked={agreed}
              onChange={(e) => setAgreed(e.target.checked)}
              className="mt-0.5 rounded border-zinc-700 bg-zinc-800 text-blue-600 focus:ring-blue-500"
            />
            <span className="text-xs text-zinc-300 leading-relaxed">
              Saya menyatakan bahwa bukti tugas ini benar milik saya, foto selfie wajah adalah wajah asli saya, dan lokasi presensi sesuai dengan saat ini.
            </span>
          </label>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-zinc-800 bg-zinc-950 flex flex-col-reverse sm:flex-row justify-end gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-zinc-300 bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 rounded-lg text-sm font-medium transition-colors cursor-pointer"
          >
            Batal
          </button>
          <button
            type="button"
            onClick={handleSubmitAttendance}
            disabled={!capturedFace || !capturedDescriptor || !geoData || !agreed || isSubmitting}
            className="inline-flex items-center justify-center px-5 py-2.5 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white rounded-lg text-sm font-bold transition-all shadow-lg shadow-blue-600/30 disabled:opacity-50 cursor-pointer"
          >
            {isSubmitting ? (
              <>
                <RefreshCw className="w-4 h-4 mr-2 animate-spin text-blue-400" />
                <span>{verifyingStatus || 'Memverifikasi Wajah & Mengirim...'}</span>
              </>
            ) : (
              <>
                <ShieldCheck className="w-4 h-4 mr-2" />
                Verifikasi & Submit Presensi
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
