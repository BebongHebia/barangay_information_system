import { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, Check, FlipHorizontal, RefreshCw, RotateCcw, X } from 'lucide-react';

interface CameraCaptureModalProps {
  residentName: string;
  onCapture: (dataUrl: string) => Promise<void> | void;
  onClose: () => void;
}

export function CameraCaptureModal({
  residentName,
  onCapture,
  onClose,
}: CameraCaptureModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>('');
  const [mirrored, setMirrored] = useState(true);
  const [starting, setStarting] = useState(true);
  const [saving, setSaving] = useState(false);
  const [capturedUrl, setCapturedUrl] = useState<string | null>(null);
  const [error, setError] = useState('');

  const stopStream = useCallback(() => {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const refreshDevices = useCallback(async () => {
    if (!navigator.mediaDevices?.enumerateDevices) return [];
    const list = await navigator.mediaDevices.enumerateDevices();
    const cams = list.filter((d) => d.kind === 'videoinput');
    setDevices(cams);
    return cams;
  }, []);

  const startCamera = useCallback(
    async (deviceId?: string) => {
      setStarting(true);
      setError('');
      stopStream();

      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        setError(
          'Camera access is not supported in this browser or context. Please use "Upload Photo" instead.'
        );
        setStarting(false);
        return;
      }

      try {
        const videoConstraint: MediaTrackConstraints = deviceId
          ? { deviceId: { exact: deviceId }, width: { ideal: 960 }, height: { ideal: 720 } }
          : { facingMode: 'user', width: { ideal: 960 }, height: { ideal: 720 } };

        const stream = await navigator.mediaDevices.getUserMedia({
          video: videoConstraint,
          audio: false,
        });
        streamRef.current = stream;

        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }

        // Enumerate devices AFTER permission grant so built-in & external USB camera labels appear
        const cams = await refreshDevices();
        const activeTrackDeviceId = stream.getVideoTracks()[0]?.getSettings()?.deviceId;
        if (activeTrackDeviceId) {
          setSelectedDeviceId(activeTrackDeviceId);
        } else if (!deviceId && cams[0]?.deviceId) {
          setSelectedDeviceId(cams[0].deviceId);
        }
      } catch (err) {
        const name = err instanceof DOMException ? err.name : '';
        if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
          setError(
            'Camera permission was denied. Allow camera access in your browser bar and click Retry, or upload a photo file.'
          );
        } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
          setError(
            'No camera detected. Connect a USB webcam or enable your laptop camera, then click Refresh Cameras.'
          );
        } else if (name === 'NotReadableError' || name === 'TrackStartError') {
          setError(
            'The selected camera is currently in use by another application. Close the other app or switch to a different camera.'
          );
        } else {
          setError(
            err instanceof Error
              ? err.message
              : 'Unable to open camera stream. Check your device connection.'
          );
        }
      } finally {
        setStarting(false);
      }
    },
    [refreshDevices, stopStream]
  );

  useEffect(() => {
    startCamera();
    return () => {
      stopStream();
    };
  }, [startCamera, stopStream]);

  // Listen for USB camera hot-plug / unplug
  useEffect(() => {
    const md = navigator.mediaDevices;
    if (!md?.addEventListener) return;
    const onChange = () => {
      refreshDevices().catch(() => {});
    };
    md.addEventListener('devicechange', onChange);
    return () => md.removeEventListener('devicechange', onChange);
  }, [refreshDevices]);

  // Close on Escape
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        stopStream();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, stopStream]);

  function handleSelectDevice(nextId: string) {
    setSelectedDeviceId(nextId);
    setCapturedUrl(null);
    startCamera(nextId);
  }

  function handleCaptureSnapshot() {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0 || video.videoHeight === 0) {
      setError('Camera feed is still initializing. Please wait a moment and try again.');
      return;
    }

    // Export clean 4:5 portrait crop (480x600) matching the ID card frame
    const targetW = 480;
    const targetH = 600;
    const targetAspect = targetW / targetH;
    const srcW = video.videoWidth;
    const srcH = video.videoHeight;
    const srcAspect = srcW / srcH;

    let cropW = srcW;
    let cropH = srcH;
    let cropX = 0;
    let cropY = 0;

    if (srcAspect > targetAspect) {
      cropH = srcH;
      cropW = Math.round(srcH * targetAspect);
      cropX = Math.round((srcW - cropW) / 2);
    } else {
      cropW = srcW;
      cropH = Math.round(srcW / targetAspect);
      cropY = Math.round((srcH - cropH) / 2);
    }

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, targetW, targetH);

    if (mirrored) {
      ctx.translate(targetW, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(video, cropX, cropY, cropW, cropH, 0, 0, targetW, targetH);

    const dataUrl = canvas.toDataURL('image/jpeg', 0.92);
    setCapturedUrl(dataUrl);
    stopStream();
  }

  function handleRetake() {
    setCapturedUrl(null);
    startCamera(selectedDeviceId || undefined);
  }

  async function handleConfirm() {
    if (!capturedUrl) return;
    setSaving(true);
    setError('');
    try {
      await onCapture(capturedUrl);
      stopStream();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save captured photo.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="no-print fixed inset-0 z-50 bg-slate-900/65 flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Capture Resident ID Photo"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          stopStream();
          onClose();
        }
      }}
    >
      <div className="bg-white border border-slate-200 rounded-lg max-w-xl w-full shadow-xl overflow-hidden my-auto">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold text-[#0F2137]">
              Take Resident ID Photograph
            </h2>
            <p className="text-[11px] text-slate-500 truncate">
              {residentName} · Supports built-in & external USB cameras
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              stopStream();
              onClose();
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-md cursor-pointer"
          >
            <X className="w-4 h-4" />
            Close
          </button>
        </div>

        <div className="p-6 space-y-4">
          {/* Camera Selector Bar */}
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <label htmlFor="camera-device-select" className="font-medium text-slate-700 shrink-0">
              Camera Source:
            </label>
            <select
              id="camera-device-select"
              value={selectedDeviceId}
              onChange={(e) => handleSelectDevice(e.target.value)}
              disabled={devices.length === 0 || saving}
              className="flex-1 min-w-[180px] px-3 py-1.5 border border-slate-300 rounded-md bg-white text-xs"
            >
              {devices.length === 0 ? (
                <option value="">Default System Camera</option>
              ) : (
                devices.map((dev, idx) => (
                  <option key={dev.deviceId || idx} value={dev.deviceId}>
                    {dev.label || `Camera ${idx + 1} (Built-in / External USB)`}
                  </option>
                ))
              )}
            </select>
            <button
              type="button"
              onClick={() => startCamera(selectedDeviceId || undefined)}
              disabled={starting || saving}
              title="Refresh camera list / reconnect"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 hover:bg-slate-50 rounded-md cursor-pointer whitespace-nowrap"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Refresh
            </button>
            {!capturedUrl && (
              <button
                type="button"
                onClick={() => setMirrored((m) => !m)}
                title="Toggle horizontal mirror"
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium border rounded-md cursor-pointer whitespace-nowrap ${
                  mirrored
                    ? 'text-[#1D4ED8] border-blue-200 bg-blue-50'
                    : 'text-slate-700 border-slate-300 hover:bg-slate-50'
                }`}
              >
                <FlipHorizontal className="w-3.5 h-3.5" />
                Mirror
              </button>
            )}
          </div>

          {error && (
            <div className="px-4 py-3 text-xs text-[#B91C1C] bg-red-50 border border-red-200 rounded-md leading-relaxed">
              {error}
            </div>
          )}

          {/* Live Video / Captured Portrait Stage */}
          <div className="relative w-full max-w-[360px] mx-auto aspect-[4/5] bg-[#0B1420] rounded-lg overflow-hidden border border-slate-300 flex items-center justify-center">
            {capturedUrl ? (
              <img
                src={capturedUrl}
                alt="Captured resident portrait preview"
                className="w-full h-full object-cover"
              />
            ) : (
              <>
                <video
                  ref={videoRef}
                  playsInline
                  autoPlay
                  muted
                  className={`w-full h-full object-cover ${mirrored ? '-scale-x-100' : ''}`}
                />
                {/* Portrait alignment guide */}
                {!starting && !error && (
                  <div
                    className="pointer-events-none absolute inset-0 flex items-center justify-center"
                    aria-hidden="true"
                  >
                    <div className="w-[62%] h-[68%] border-2 border-dashed border-white/60 rounded-full -translate-y-4" />
                    <div className="absolute bottom-3 inset-x-0 text-center">
                      <span className="px-2.5 py-1 text-[10px] font-medium text-white bg-black/55 rounded">
                        Center face inside frame (4:5 ID crop)
                      </span>
                    </div>
                  </div>
                )}
                {starting && (
                  <p className="absolute text-xs text-slate-300">Connecting to camera...</p>
                )}
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-200 text-xs">
            <button
              type="button"
              onClick={() => {
                stopStream();
                onClose();
              }}
              className="px-4 py-2 font-medium text-slate-600 border border-slate-300 hover:bg-slate-50 rounded-md cursor-pointer"
            >
              Cancel
            </button>

            <div className="flex items-center gap-2">
              {capturedUrl ? (
                <>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={handleRetake}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 font-medium text-slate-700 border border-slate-300 hover:bg-slate-50 rounded-md cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Retake
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={handleConfirm}
                    className="inline-flex items-center gap-1.5 px-5 py-2 font-semibold text-white bg-[#15803D] hover:bg-[#166534] disabled:opacity-60 rounded-md cursor-pointer"
                  >
                    <Check className="w-4 h-4" />
                    {saving ? 'Saving Photo...' : 'Use Photo on ID'}
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  disabled={starting || Boolean(error)}
                  onClick={handleCaptureSnapshot}
                  className="inline-flex items-center gap-1.5 px-5 py-2 font-semibold text-white bg-[#4338CA] hover:bg-[#3730A3] disabled:opacity-50 rounded-md cursor-pointer"
                >
                  <Camera className="w-4 h-4" />
                  Capture Photo
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
