"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export type WebcamStatus = "idle" | "starting" | "active" | "error";
export type CameraFacingMode = "user" | "environment";

function detectDefaultFacingMode(): CameraFacingMode {
  if (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(pointer: coarse)").matches
  ) {
    return "environment";
  }
  return "user";
}

function describeCameraError(err: unknown): string {
  if (err && typeof err === "object" && "name" in err) {
    const name = String((err as { name: string }).name);
    if (name === "NotAllowedError" || name === "PermissionDeniedError") {
      return "Camera permission denied. Allow camera access in your browser bar and try again.";
    }
    if (name === "NotFoundError" || name === "DevicesNotFoundError") {
      return "No camera found on this device. Connect a webcam and try again.";
    }
    if (name === "NotReadableError" || name === "TrackStartError") {
      return "Camera is in use by another application. Close the other app and try again.";
    }
  }
  return "Could not access camera. Check browser permissions and try again.";
}

function stopTracks(stream: MediaStream | null): void {
  if (!stream) return;
  for (const track of stream.getTracks()) {
    track.stop();
  }
}

export function useWebcam() {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const mountedRef = useRef(true);
  const requestIdRef = useRef(0);

  const [status, setStatus] = useState<WebcamStatus>("idle");
  const [error, setError] = useState<string | null>(null);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [activeDeviceId, setActiveDeviceId] = useState("");
  const [facingMode, setFacingMode] = useState<CameraFacingMode>(
    detectDefaultFacingMode
  );
  const facingModeRef = useRef<CameraFacingMode>(facingMode);
  facingModeRef.current = facingMode;

  const stopStream = useCallback(() => {
    stopTracks(streamRef.current);
    streamRef.current = null;
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const stop = useCallback(() => {
    requestIdRef.current += 1;
    stopStream();
    setStatus("idle");
    setError(null);
  }, [stopStream]);

  const start = useCallback(
    async (deviceId?: string, overrideFacing?: CameraFacingMode) => {
      const reqId = ++requestIdRef.current;
      stopStream();
      setError(null);

      if (
        typeof navigator === "undefined" ||
        !navigator.mediaDevices?.getUserMedia
      ) {
        setStatus("error");
        setError(
          "Camera API unavailable in this browser context (requires HTTPS or localhost)."
        );
        return;
      }

      const targetFacing = overrideFacing ?? facingModeRef.current;
      setStatus("starting");

      try {
        const videoConstraint: MediaTrackConstraints = deviceId
          ? {
              deviceId: { exact: deviceId },
              width: { ideal: 1280 },
              height: { ideal: 720 },
            }
          : {
              facingMode: { ideal: targetFacing },
              width: { ideal: 1280 },
              height: { ideal: 720 },
            };

        let stream: MediaStream;
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: videoConstraint,
            audio: false,
          });
        } catch (firstErr) {
          const errName =
            firstErr && typeof firstErr === "object" && "name" in firstErr
              ? String((firstErr as { name: string }).name)
              : "";
          if (
            !deviceId &&
            (errName === "OverconstrainedError" || errName === "NotFoundError")
          ) {
            stream = await navigator.mediaDevices.getUserMedia({
              video: true,
              audio: false,
            });
          } else {
            throw firstErr;
          }
        }

        if (!mountedRef.current || reqId !== requestIdRef.current) {
          stopTracks(stream);
          return;
        }

        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }

        if (!mountedRef.current || reqId !== requestIdRef.current) {
          stopStream();
          return;
        }

        const currentTrack = stream.getVideoTracks()[0];
        const settings = currentTrack?.getSettings?.();
        const trackDeviceId = settings?.deviceId ?? deviceId ?? "";
        setActiveDeviceId(trackDeviceId);
        if (
          settings?.facingMode === "user" ||
          settings?.facingMode === "environment"
        ) {
          setFacingMode(settings.facingMode);
        }

        if (navigator.mediaDevices.enumerateDevices) {
          const all = await navigator.mediaDevices.enumerateDevices();
          if (!mountedRef.current || reqId !== requestIdRef.current) {
            stopStream();
            return;
          }
          setDevices(all.filter((d) => d.kind === "videoinput"));
        }

        setStatus("active");
      } catch (err) {
        if (!mountedRef.current || reqId !== requestIdRef.current) return;
        stopStream();
        setStatus("error");
        setError(describeCameraError(err));
      }
    },
    [stopStream]
  );

  const switchDevice = useCallback(
    async (deviceId: string) => {
      await start(deviceId);
    },
    [start]
  );

  const toggleFacingMode = useCallback(async () => {
    const next: CameraFacingMode =
      facingModeRef.current === "environment" ? "user" : "environment";
    setFacingMode(next);
    facingModeRef.current = next;
    await start(undefined, next);
  }, [start]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      requestIdRef.current += 1;
      stopStream();
    };
  }, [stopStream]);

  return {
    videoRef,
    status,
    error,
    devices,
    activeDeviceId,
    facingMode,
    start,
    stop,
    switchDevice,
    toggleFacingMode,
  };
}
