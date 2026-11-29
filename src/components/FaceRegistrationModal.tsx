import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  Camera,
  RefreshCw,
  CheckCircle,
  AlertCircle,
  ShieldCheck,
  Sparkles,
  X,
  SwitchCamera,
  ExternalLink,
  Lock,
  RotateCcw,
  Eye,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  analyzeFaceFrame,
  captureBoundedVideoFrame,
  FaceAnalysisResult,
  loadFaceModels,
} from '../utils/faceRecognition';

interface FaceRegistrationModalProps {
  isOpen: boolean;
  onSuccess?: () => void;
  canDismiss?: boolean;
  onClose?: () => void;
}

export function FaceRegistrationModal({
  isOpen,
  onSuccess,
  canDismiss = true,
  onClose,
}: FaceRegistrationModalProps) {
  const { token, user, updateUser } = useAuth();
  const [capturedPhoto, setCapturedPhoto] = useState<string | null>(null);
  const [capturedDescriptor, setCapturedDescriptor] = useState<number[] | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isExtracting, setIsExtracting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isPermissionDenied, setIsPermissionDenied] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [hasMultipleCameras, setHasMultipleCameras] = useState(false);
  const [isCameraReady, setIsCameraReady] = useState(false);
  const [isRequestingCamera, setIsRequestingCamera] = useState(false);

  // Self-hosted face recognition & liveness state
  const [modelsLoaded, setModelsLoaded] = useState(false);
  const [modelsLoading, setModelsLoading] = useState(false);
  const [faceAnalysis, setFaceAnalysis] = useState<FaceAnalysisResult | null>(null);
  const [livenessVerified, setLivenessVerified] = useState(false);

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

  // Check if multiple camera devices exist
  useEffect(() => {
    if (navigator.mediaDevices?.enumerateDevices) {
      navigator.mediaDevices
        .enumerateDevices()
        .then((devices) => {
          const videoInputs = devices.filter((d) => d.kind === 'videoinput');
          setHasMultipleCameras(videoInputs.length > 1);
        })
        .catch(() => {});
    }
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

  // Request camera stream with resilient multi-tier fallback
  const startCamera = useCallback(
    async (modeOverride?: 'user' | 'environment') => {
      const targetMode = modeOverride ?? facingMode;
      setErrorMsg(null);
      setIsPermissionDenied(false);
      setIsCameraReady(false);
      setIsRequestingCamera(true);
      resetLiveness();

      if (!navigator.mediaDevices?.getUserMedia) {
        setErrorMsg(
          'Browser Anda tidak mendukung akses kamera langsung (WebRTC getUserMedia). Pastikan menggunakan browser modern melalui HTTPS.'
        );
        setIsPermissionDenied(true);
        setIsRequestingCamera(false);
        return;
      }

      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }

      let mediaStream: MediaStream | null = null;

      try {
        try {
          mediaStream = await navigator.mediaDevices.getUserMedia({
            video: {
              facingMode: { ideal: targetMode },
              width: { ideal: 640 },
              height: { ideal: 640 },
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
              video: { facingMode: { ideal: targetMode } },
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
        console.warn('Camera access unavailable:', err?.name, err?.message);
        if (
          err?.name === 'NotAllowedError' ||
          err?.name === 'PermissionDeniedError' ||
          (err?.message && err.message.toLowerCase().includes('denied'))
        ) {
          setIsPermissionDenied(true);
          setErrorMsg('Izin akses kamera diblokir atau belum diberikan oleh browser Anda.');
        } else if (err?.name === 'NotFoundError' || err?.name === 'DevicesNotFoundError') {
          setErrorMsg('Perangkat kamera tidak ditemukan pada perangkat Anda.');
        } else {
          setErrorMsg(
            'Kamera tidak dapat diaktifkan: ' +
              (err?.message || 'Pastikan tidak ada aplikasi lain yang sedang menggunakan kamera.')
          );
        }
      } finally {
        setIsRequestingCamera(false);
      }
    },
    [facingMode, resetLiveness]
  );

  // Load local neural models & manage modal open/close lifecycle
  useEffect(() => {
    let cancelled = false;

    if (isOpen && !capturedPhoto && !isSuccess) {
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
            setErrorMsg('Gagal memuat model pengenalan wajah lokal. Periksa koneksi lalu muat ulang halaman.');
          }
        });

      startCamera();
    } else if (!isOpen) {
      stopCamera();
      setCapturedPhoto(null);
      setCapturedDescriptor(null);
      setErrorMsg(null);
      setIsPermissionDenied(false);
      setIsSuccess(false);
      resetLiveness();
    }

    return () => {
      cancelled = true;
      stopCamera();
    };
  }, [isOpen]);

  // Continuous live frame analysis & liveness check
  useEffect(() => {
    if (!isOpen || !isCameraReady || !modelsLoaded || capturedPhoto || isSuccess) {
      return;
    }

    let cancelled = false;
    let timerId: number | undefined;

    const runAnalysisLoop = async () => {
      if (cancelled || !videoRef.current || videoRef.current.readyState < 2) {
        if (!cancelled) {
          timerId = window.setTimeout(runAnalysisLoop, 200);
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
            // Keep open-eye baseline updated cleanly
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
        timerId = window.setTimeout(runAnalysisLoop, 180);
      }
    };

    timerId = window.setTimeout(runAnalysisLoop, 180);

    return () => {
      cancelled = true;
      if (timerId !== undefined) window.clearTimeout(timerId);
    };
  }, [isOpen, isCameraReady, modelsLoaded, capturedPhoto, isSuccess]);

  const toggleFacingMode = () => {
    const nextMode = facingMode === 'user' ? 'environment' : 'user';
    setFacingMode(nextMode);
    stopCamera();
    setTimeout(() => {
      startCamera(nextMode);
    }, 150);
  };

  const handleCapture = async () => {
    if (!videoRef.current || isExtracting) return;
    setErrorMsg(null);
    setIsExtracting(true);

    try {
      const captured = captureBoundedVideoFrame(
        videoRef.current,
        facingMode === 'user',
        640,
        0.88
      );
      if (!captured) {
        setErrorMsg('Gagal menangkap frame kamera. Pastikan kamera aktif.');
        return;
      }

      const analysis = await analyzeFaceFrame(captured.canvas, true);
      if (analysis.status !== 'READY' || !analysis.descriptor || analysis.descriptor.length !== 128) {
        setErrorMsg(analysis.message || 'Wajah tidak terdeteksi jelas saat diambil. Coba posisikan ulang.');
        return;
      }

      setCapturedPhoto(captured.dataUrl);
      setCapturedDescriptor(analysis.descriptor);
      stopCamera();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Gagal memproses biometrik wajah dari kamera.');
    } finally {
      setIsExtracting(false);
    }
  };

  const handleRetake = () => {
    setCapturedPhoto(null);
    setCapturedDescriptor(null);
    setErrorMsg(null);
    setIsPermissionDenied(false);
    resetLiveness();
    startCamera();
  };

  const handleSaveFace = async () => {
    if (!capturedPhoto || !capturedDescriptor) return;
    setIsSubmitting(true);
    setErrorMsg(null);

    try {
      const res = await fetch('/api/student/face/enroll', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          faceImageBase64: capturedPhoto,
          faceDescriptor: capturedDescriptor,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Gagal mendaftarkan wajah');
      }

      updateUser({
        faceEnrolled: true,
        facePhotoUrl: data.user.facePhotoUrl,
        faceEnrolledAt: data.user.faceEnrolledAt,
      });

      setIsSuccess(true);
      setTimeout(() => {
        if (onSuccess) onSuccess();
        if (onClose) onClose();
      }, 1600);
    } catch (err: any) {
      console.warn('Enrollment error:', err?.message || err);
      setErrorMsg(err.message || 'Terjadi kesalahan saat menyimpan wajah');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleReloadPage = () => {
    window.location.reload();
  };

  if (!isOpen) return null;

  const canCapture =
    isCameraReady &&
    modelsLoaded &&
    !isExtracting &&
    faceAnalysis?.status === 'READY' &&
    livenessVerified;

  const ovalBorderClass = !isCameraReady || !modelsLoaded
    ? 'border-blue-400/60'
    : faceAnalysis?.status === 'READY' && livenessVerified
    ? 'border-emerald-400 shadow-[0_0_24px_rgba(16,185,129,0.45)]'
    : faceAnalysis?.status === 'READY'
    ? 'border-amber-400 shadow-[0_0_20px_rgba(245,158,11,0.35)]'
    : 'border-red-400/70';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md animate-fade-in">
      <div className="bg-zinc-900 border border-zinc-700/80 rounded-2xl max-w-lg w-full max-h-[92vh] overflow-hidden shadow-2xl flex flex-col">
        {/* Header */}
        <div className="px-6 py-4 border-b border-zinc-800 bg-zinc-950 flex items-center justify-between shrink-0">
          <div className="flex items-center space-x-3">
            <div className="p-2 bg-blue-500/10 border border-blue-500/20 rounded-xl text-blue-400">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-zinc-100 flex items-center gap-1.5">
                Registrasi Face ID Mahasiswa
                <span className="text-[10px] bg-blue-500/20 text-blue-300 border border-blue-500/30 px-2 py-0.5 rounded-full font-medium">
                  Biometrik Lokal
                </span>
              </h3>
              <p className="text-xs text-zinc-400">
                Halo, {user?.name} ({user?.npm})
              </p>
            </div>
          </div>
          {canDismiss && onClose && (
            <button
              onClick={onClose}
              className="p-1.5 text-zinc-400 hover:text-white hover:bg-zinc-800 rounded-lg transition-colors cursor-pointer"
              title="Tutup"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>

        {/* Body */}
        <div className="p-6 space-y-4 overflow-y-auto flex-1">
          {isSuccess ? (
            <div className="py-8 text-center space-y-3 animate-scale-up">
              <div className="w-16 h-16 bg-emerald-500/20 border border-emerald-500/40 rounded-full flex items-center justify-center mx-auto text-emerald-400">
                <CheckCircle className="w-8 h-8" />
              </div>
              <h4 className="text-lg font-bold text-zinc-100">Face ID Berhasil Didaftarkan!</h4>
              <p className="text-xs text-zinc-400 max-w-xs mx-auto">
                Data biometrik wajah Anda telah tersimpan di sistem. Sekarang Anda dapat melakukan presensi tugas dengan aman dan cepat.
              </p>
            </div>
          ) : (
            <>
              {/* Instructions banner */}
              <div className="bg-blue-950/40 border border-blue-900/50 rounded-xl p-3 text-xs text-blue-200 flex items-start gap-2.5">
                <Sparkles className="w-4 h-4 text-blue-400 shrink-0 mt-0.5" />
                <span>
                  Posisikan wajah lurus di dalam lingkaran oval dengan cahaya terang, lalu{' '}
                  <strong>kedipkan mata atau gerakkan wajah sedikit</strong> hingga status aktif.
                </span>
              </div>

              {/* Error Notification */}
              {errorMsg && (
                <div className="p-3 bg-red-950/40 border border-red-900/50 rounded-xl text-xs text-red-300 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <p className="font-medium">{errorMsg}</p>
                    {isPermissionDenied && (
                      <p className="text-[11px] text-red-400/90">
                        Browser membutuhkan izin kamera untuk memverifikasi wajah Anda secara langsung.
                      </p>
                    )}
                  </div>
                </div>
              )}

              {/* Camera Viewport / Photo Preview */}
              <div className="relative aspect-square max-w-[340px] mx-auto rounded-2xl overflow-hidden bg-zinc-950 border-2 border-zinc-700/80 shadow-inner flex items-center justify-center">
                {capturedPhoto ? (
                  <div className="relative w-full h-full">
                    <img
                      src={capturedPhoto}
                      alt="Captured Face"
                      className="w-full h-full object-cover"
                    />
                    <div className="absolute inset-0 border-4 border-emerald-500/60 rounded-2xl pointer-events-none"></div>
                    <div className="absolute bottom-3 inset-x-3 bg-black/75 backdrop-blur-sm border border-emerald-500/40 rounded-lg px-3 py-1.5 text-[11px] text-emerald-300 flex items-center justify-center gap-1.5 font-medium">
                      <CheckCircle className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                      Biometrik wajah (128-D) berhasil diekstrak
                    </div>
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
                      className={`w-full h-full object-cover transition-opacity duration-300 ${
                        facingMode === 'user' ? 'scale-x-[-1]' : ''
                      } ${isCameraReady ? 'opacity-100' : 'opacity-0'}`}
                    />

                    {/* Camera or Model Loading Spinner */}
                    {(!isCameraReady || modelsLoading) && !isPermissionDenied && (
                      <div className="absolute inset-0 flex flex-col items-center justify-center text-zinc-400 gap-2 p-4 text-center bg-zinc-950/70">
                        <RefreshCw className="w-6 h-6 animate-spin text-blue-400" />
                        <span className="text-xs">
                          {isRequestingCamera
                            ? 'Menghubungkan ke kamera perangkat...'
                            : modelsLoading
                            ? 'Memuat model pengenalan wajah...'
                            : 'Menyiapkan kamera...'}
                        </span>
                      </div>
                    )}

                    {/* Camera Permission Denied / Action UI */}
                    {isPermissionDenied && !capturedPhoto && (
                      <div className="absolute inset-0 flex flex-col items-center justify-center text-center p-5 bg-zinc-950 text-zinc-300 gap-3">
                        <div className="w-12 h-12 rounded-full bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400">
                          <Lock className="w-6 h-6" />
                        </div>
                        <div className="space-y-1">
                          <p className="text-xs font-bold text-zinc-100">Izin Kamera Diperlukan</p>
                          <p className="text-[11px] text-zinc-400 leading-relaxed max-w-[260px]">
                            Klik tombol di bawah untuk meminta izin akses kamera browser, atau aktifkan pada ikon gembok di address bar.
                          </p>
                        </div>

                        <div className="flex flex-col w-full gap-2 pt-1 max-w-[260px]">
                          <button
                            type="button"
                            onClick={() => startCamera()}
                            disabled={isRequestingCamera}
                            className="w-full px-4 py-2.5 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 shadow-lg shadow-blue-600/30 transition-all cursor-pointer"
                          >
                            {isRequestingCamera ? (
                              <>
                                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                                Membuka Kamera...
                              </>
                            ) : (
                              <>
                                <Camera className="w-3.5 h-3.5" />
                                Izinkan & Aktifkan Kamera
                              </>
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={handleReloadPage}
                            className="w-full px-4 py-1.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 rounded-lg text-xs transition-colors border border-zinc-700 cursor-pointer flex items-center justify-center gap-1"
                          >
                            <RotateCcw className="w-3 h-3" />
                            Muat Ulang Halaman
                          </button>

                          {isInIframe && (
                            <a
                              href={typeof window !== 'undefined' ? window.location.href : '#'}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="w-full px-4 py-2 bg-blue-950/60 hover:bg-blue-900/60 text-blue-300 hover:text-white rounded-lg text-xs font-semibold transition-colors border border-blue-700/60 cursor-pointer flex items-center justify-center gap-1.5 shadow-sm text-center"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                              Buka di Tab Baru (Disarankan)
                            </a>
                          )}
                        </div>
                      </div>
                    )}

                    {/* Face Guide Overlay Oval */}
                    {!isPermissionDenied && (
                      <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
                        <div
                          className={`w-52 h-68 border-2 border-dashed rounded-[50%] transition-all duration-200 ${ovalBorderClass}`}
                        ></div>
                      </div>
                    )}

                    {/* Live Face Detection & Liveness HUD */}
                    {isCameraReady && modelsLoaded && !isPermissionDenied && (
                      <div className="absolute bottom-2.5 inset-x-2.5 pointer-events-none">
                        <div
                          className={`px-3 py-1.5 rounded-lg backdrop-blur-md text-[11px] font-medium flex items-center justify-center gap-1.5 border ${
                            faceAnalysis?.status === 'READY' && livenessVerified
                              ? 'bg-emerald-950/85 border-emerald-500/50 text-emerald-300'
                              : faceAnalysis?.status === 'READY'
                              ? 'bg-amber-950/85 border-amber-500/50 text-amber-200'
                              : 'bg-black/80 border-zinc-700 text-zinc-200'
                          }`}
                        >
                          {faceAnalysis?.status === 'READY' && livenessVerified ? (
                            <>
                              <CheckCircle className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                              <span>Wajah siap! Klik tombol Ambil Foto di bawah.</span>
                            </>
                          ) : faceAnalysis?.status === 'READY' ? (
                            <>
                              <Eye className="w-3.5 h-3.5 text-amber-400 shrink-0 animate-pulse" />
                              <span>Kedipkan mata atau gerakkan kepala sedikit...</span>
                            </>
                          ) : (
                            <>
                              <AlertCircle className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                              <span>{faceAnalysis?.message || 'Mendeteksi wajah...'}</span>
                            </>
                          )}
                        </div>
                      </div>
                    )}

                    {/* Camera Flip button */}
                    {hasMultipleCameras && !isPermissionDenied && (
                      <button
                        type="button"
                        onClick={toggleFacingMode}
                        className="absolute top-3 right-3 p-2 bg-black/60 hover:bg-black/80 text-white rounded-full backdrop-blur-sm border border-white/20 transition-all cursor-pointer"
                        title="Ganti Kamera Depan/Belakang"
                      >
                        <SwitchCamera className="w-4 h-4" />
                      </button>
                    )}
                  </>
                )}
              </div>

              {/* Detailed camera guide if permission is denied */}
              {isPermissionDenied && (
                <div className="bg-zinc-950/80 border border-zinc-800 rounded-xl p-3 text-[11px] text-zinc-400 space-y-1.5">
                  <div className="flex items-center gap-1.5 font-semibold text-zinc-200">
                    <Lock className="w-3.5 h-3.5 text-blue-400" />
                    <span>Petunjuk Mengaktifkan Izin Kamera:</span>
                  </div>
                  <ol className="list-decimal list-inside space-y-1 text-zinc-400">
                    <li>
                      Klik ikon <strong>Gembok</strong> atau <strong>Setelan Situs</strong> di sebelah kiri kolom URL browser.
                    </li>
                    <li>
                      Ubah setelan <strong>Kamera</strong> menjadi <strong>Izinkan (Allow)</strong>.
                    </li>
                    <li>
                      Klik tombol <strong>Izinkan & Aktifkan Kamera</strong> di atas atau muat ulang halaman.
                    </li>
                  </ol>
                </div>
              )}

              {/* Action Buttons */}
              <div className="pt-2">
                {capturedPhoto ? (
                  <div className="flex gap-2.5">
                    <button
                      type="button"
                      onClick={handleRetake}
                      disabled={isSubmitting}
                      className="flex-1 px-4 py-2.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 border border-zinc-700 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
                    >
                      Ambil Ulang Foto
                    </button>
                    <button
                      type="button"
                      onClick={handleSaveFace}
                      disabled={isSubmitting || !capturedDescriptor}
                      className="flex-1 inline-flex items-center justify-center px-4 py-2.5 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-xs font-bold transition-all shadow-lg shadow-blue-600/30 disabled:opacity-50 cursor-pointer"
                    >
                      {isSubmitting ? (
                        <>
                          <RefreshCw className="w-4 h-4 mr-1.5 animate-spin" />
                          Menyimpan Wajah...
                        </>
                      ) : (
                        <>
                          <CheckCircle className="w-4 h-4 mr-1.5" />
                          Daftarkan Wajah Saya
                        </>
                      )}
                    </button>
                  </div>
                ) : (
                  <div>
                    <button
                      type="button"
                      onClick={isPermissionDenied ? () => startCamera() : handleCapture}
                      disabled={!isPermissionDenied && !canCapture}
                      className="w-full inline-flex items-center justify-center px-4 py-3 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white rounded-xl text-sm font-semibold transition-all shadow-lg shadow-blue-600/30 disabled:opacity-50 cursor-pointer"
                    >
                      {isPermissionDenied ? (
                        <>
                          <Camera className="w-4 h-4 mr-2" />
                          Minta Izin & Buka Kamera
                        </>
                      ) : isExtracting ? (
                        <>
                          <RefreshCw className="w-4 h-4 mr-2 animate-spin" />
                          Memproses Biometrik...
                        </>
                      ) : (
                        <>
                          <Camera className="w-4 h-4 mr-2" />
                          {canCapture ? 'Ambil Foto Wajah' : 'Menunggu Deteksi & Kedipan...'}
                        </>
                      )}
                    </button>
                  </div>
                )}
              </div>

              {/* Close / Later Option */}
              {canDismiss && onClose && !isSuccess && (
                <div className="text-center pt-1">
                  <button
                    type="button"
                    onClick={onClose}
                    className="text-xs text-zinc-400 hover:text-zinc-200 cursor-pointer"
                  >
                    Tutup
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
