import React, { useCallback, useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import { Camera, X } from 'lucide-react';
import { extractQrPostCode, QrCodeInputSchema } from '../../security/schemas';

export interface QrCameraScannerProps {
  onDetected: (postCode: string) => void;
  onClose: () => void;
}

interface BarcodeDetectorResult {
  rawValue?: string;
}

interface BarcodeDetectorInstance {
  detect: (source: HTMLVideoElement) => Promise<BarcodeDetectorResult[]>;
}

interface BarcodeDetectorConstructor {
  new (options?: { formats?: string[] }): BarcodeDetectorInstance;
}

const SCAN_INTERVAL_MS = 120;
const MAX_SCAN_CANVAS_DIMENSION = 960;

function mapCameraErrorMessage(error: unknown): string {
  const errName =
    typeof error === 'object' && error !== null && 'name' in error
      ? String((error as { name?: unknown }).name ?? '')
      : '';

  if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError') {
    return 'Permissão da câmera negada. Autorize o acesso à câmera ou digite o código do poste abaixo.';
  }
  if (errName === 'NotFoundError' || errName === 'DevicesNotFoundError') {
    return 'Nenhuma câmera disponível neste dispositivo. Digite o código do poste manualmente.';
  }
  if (errName === 'NotReadableError' || errName === 'TrackStartError') {
    return 'A câmera está em uso por outro aplicativo. Feche outros apps ou use a entrada manual.';
  }
  return 'Não foi possível iniciar a câmera neste navegador. Use a entrada manual abaixo.';
}

/**
 * Inline live QR camera scanner for UFSC lamp post plaques.
 * Uses native BarcodeDetector when available and falls back to offscreen canvas + jsQR (Safari/iOS).
 * Must only be mounted after an explicit user click.
 */
export const QrCameraScanner: React.FC<QrCameraScannerProps> = ({
  onDetected,
  onClose,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafIdRef = useRef<number | null>(null);
  const lastScanAtRef = useRef<number>(0);
  const isDetectingRef = useRef<boolean>(false);
  const detectedHandledRef = useRef<boolean>(false);
  const mountedRef = useRef<boolean>(true);

  const onDetectedRef = useRef(onDetected);
  onDetectedRef.current = onDetected;
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const [isStarting, setIsStarting] = useState(true);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [invalidQrNotice, setInvalidQrNotice] = useState<string | null>(null);

  const stopCameraResources = useCallback(() => {
    if (
      rafIdRef.current !== null &&
      typeof window !== 'undefined' &&
      typeof window.cancelAnimationFrame === 'function'
    ) {
      window.cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }

    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // ignore track stop failures during teardown
        }
      });
      streamRef.current = null;
    }

    if (videoRef.current) {
      try {
        videoRef.current.pause();
      } catch {
        // ignore pause failures in headless DOM
      }
      videoRef.current.srcObject = null;
    }
  }, []);

  const handleCloseClick = useCallback(() => {
    stopCameraResources();
    onCloseRef.current();
  }, [stopCameraResources]);

  useEffect(() => {
    mountedRef.current = true;
    detectedHandledRef.current = false;
    let cancelled = false;

    const handleRawQrValue = (rawValue: string) => {
      if (cancelled || !mountedRef.current || detectedHandledRef.current) return;

      const candidate = extractQrPostCode(rawValue);
      const parsed = QrCodeInputSchema.safeParse(candidate);

      if (parsed.success) {
        detectedHandledRef.current = true;
        setInvalidQrNotice(null);
        stopCameraResources();
        onDetectedRef.current(parsed.data);
        return;
      }

      setInvalidQrNotice(
        'QR Code reconhecido, mas não é uma etiqueta de poste da UFSC (ex: POSTE-BU-01). Aponte para a placa do poste.'
      );
    };

    const createBarcodeDetector = (): BarcodeDetectorInstance | null => {
      if (typeof window === 'undefined' || !('BarcodeDetector' in window)) {
        return null;
      }
      try {
        const DetectorCtor = (
          window as unknown as { BarcodeDetector?: BarcodeDetectorConstructor }
        ).BarcodeDetector;
        if (typeof DetectorCtor !== 'function') return null;
        return new DetectorCtor({ formats: ['qr_code'] });
      } catch {
        return null;
      }
    };

    const decodeWithJsQr = (video: HTMLVideoElement): string | null => {
      const vw = video.videoWidth;
      const vh = video.videoHeight;
      if (!vw || !vh) return null;

      const scale =
        Math.max(vw, vh) > MAX_SCAN_CANVAS_DIMENSION
          ? MAX_SCAN_CANVAS_DIMENSION / Math.max(vw, vh)
          : 1;
      const width = Math.max(1, Math.round(vw * scale));
      const height = Math.max(1, Math.round(vh * scale));

      if (!canvasRef.current) {
        canvasRef.current = document.createElement('canvas');
      }
      const canvas = canvasRef.current;
      if (canvas.width !== width) canvas.width = width;
      if (canvas.height !== height) canvas.height = height;

      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return null;

      ctx.drawImage(video, 0, 0, width, height);
      const imageData = ctx.getImageData(0, 0, width, height);
      const result = jsQR(imageData.data, width, height, {
        inversionAttempts: 'dontInvert',
      });
      return result?.data ?? null;
    };

    const startScanner = async () => {
      if (
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices ||
        typeof navigator.mediaDevices.getUserMedia !== 'function'
      ) {
        if (!cancelled && mountedRef.current) {
          setIsStarting(false);
          setCameraError(
            'Câmera indisponível neste navegador ou em conexão não segura (HTTPS). Use a entrada manual abaixo.'
          );
        }
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        });

        if (cancelled || !mountedRef.current) {
          stream.getTracks().forEach((track) => {
            try {
              track.stop();
            } catch {
              // ignore cleanup errors
            }
          });
          return;
        }

        streamRef.current = stream;
        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          try {
            const playResult = video.play();
            if (playResult && typeof playResult.catch === 'function') {
              playResult.catch(() => {
                // Autoplay is already configured; ignore headless play rejection
              });
            }
          } catch {
            // ignore play failures in minimal DOM environments
          }
        }

        if (mountedRef.current) {
          setIsStarting(false);
          setCameraError(null);
        }

        const barcodeDetector = createBarcodeDetector();

        const scanFrame = (timestamp: number) => {
          if (cancelled || !mountedRef.current || detectedHandledRef.current) {
            return;
          }

          const activeVideo = videoRef.current;
          const canReadFrame =
            activeVideo &&
            activeVideo.readyState >= 2 &&
            activeVideo.videoWidth > 0 &&
            activeVideo.videoHeight > 0;

          if (
            canReadFrame &&
            !isDetectingRef.current &&
            timestamp - lastScanAtRef.current >= SCAN_INTERVAL_MS
          ) {
            lastScanAtRef.current = timestamp;

            if (barcodeDetector) {
              isDetectingRef.current = true;
              barcodeDetector
                .detect(activeVideo)
                .then((codes) => {
                  const firstValue = codes.find(
                    (c) => typeof c.rawValue === 'string' && c.rawValue.trim().length > 0
                  )?.rawValue;
                  if (firstValue) {
                    handleRawQrValue(firstValue);
                  }
                })
                .catch(() => {
                  // Frame-level detection error; fallback on next frame
                })
                .finally(() => {
                  isDetectingRef.current = false;
                });
            } else {
              try {
                const decoded = decodeWithJsQr(activeVideo);
                if (decoded) {
                  handleRawQrValue(decoded);
                }
              } catch {
                // Ignore transient canvas decode errors
              }
            }
          }

          if (
            !cancelled &&
            !detectedHandledRef.current &&
            typeof window !== 'undefined' &&
            typeof window.requestAnimationFrame === 'function'
          ) {
            rafIdRef.current = window.requestAnimationFrame(scanFrame);
          }
        };

        if (
          typeof window !== 'undefined' &&
          typeof window.requestAnimationFrame === 'function'
        ) {
          rafIdRef.current = window.requestAnimationFrame(scanFrame);
        }
      } catch (err) {
        stopCameraResources();
        if (!cancelled && mountedRef.current) {
          setIsStarting(false);
          setCameraError(mapCameraErrorMessage(err));
        }
      }
    };

    void startScanner();

    return () => {
      cancelled = true;
      mountedRef.current = false;
      stopCameraResources();
    };
  }, [stopCameraResources]);

  return (
    <div
      data-testid="qr-camera-scanner"
      className="rounded-2xl bg-[#0B1120] text-white border border-white/15 p-3.5 space-y-3 shadow-sm"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span
            aria-hidden="true"
            className={`w-2 h-2 rounded-full shrink-0 ${
              cameraError
                ? 'bg-[#EF4444]'
                : isStarting
                  ? 'bg-[#F7C648] motion-safe:animate-pulse'
                  : 'bg-[#10B981] motion-safe:animate-pulse'
            }`}
          />
          <Camera className="w-4 h-4 text-[#5EC2F3] shrink-0" aria-hidden="true" />
          <span className="text-xs font-semibold truncate">
            {isStarting ? 'Iniciando câmera...' : 'Leitor QR ao vivo'}
          </span>
        </div>

        <button
          type="button"
          onClick={handleCloseClick}
          className="min-h-[44px] px-3.5 rounded-full bg-white/10 hover:bg-white/18 border border-white/15 text-xs font-semibold text-white inline-flex items-center gap-1.5 transition-all active:scale-[0.97] cursor-pointer shrink-0"
        >
          <X className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Fechar câmera</span>
        </button>
      </div>

      {!cameraError && (
        <div className="relative w-full aspect-[4/3] max-h-64 rounded-xl overflow-hidden bg-black border border-white/10">
          <video
            ref={videoRef}
            playsInline
            muted
            autoPlay
            aria-label="Câmera ao vivo para leitura de código QR do poste"
            className="w-full h-full object-cover"
          />

          {/* Discreet Apple-style corner reticle overlay */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 flex items-center justify-center"
          >
            <div className="relative w-44 h-44 sm:w-48 sm:h-48">
              <span className="absolute top-0 left-0 w-7 h-7 border-t-[3px] border-l-[3px] border-[#5EC2F3] rounded-tl-xl" />
              <span className="absolute top-0 right-0 w-7 h-7 border-t-[3px] border-r-[3px] border-[#5EC2F3] rounded-tr-xl" />
              <span className="absolute bottom-0 left-0 w-7 h-7 border-b-[3px] border-l-[3px] border-[#5EC2F3] rounded-bl-xl" />
              <span className="absolute bottom-0 right-0 w-7 h-7 border-b-[3px] border-r-[3px] border-[#5EC2F3] rounded-br-xl" />
            </div>
          </div>
        </div>
      )}

      {cameraError ? (
        <div
          role="alert"
          className="p-3 rounded-xl bg-[#EF4444]/18 border border-[#EF4444]/40 text-xs text-[#FCA5A5] font-medium"
        >
          {cameraError}
        </div>
      ) : invalidQrNotice ? (
        <div
          role="alert"
          className="p-3 rounded-xl bg-[#F7C648]/15 border border-[#F7C648]/40 text-xs text-[#FFE270] font-medium"
        >
          {invalidQrNotice}
        </div>
      ) : (
        <div
          role="status"
          aria-live="polite"
          className="text-xs text-white/80 text-center px-2"
        >
          {isStarting
            ? 'Aguardando autorização da câmera...'
            : 'Aponte a câmera para a etiqueta QR afixada no poste da UFSC.'}
        </div>
      )}
    </div>
  );
};
