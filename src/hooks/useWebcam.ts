"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export type WebcamStatus = "idle" | "starting" | "active" | "error";

function describeCameraError(err: unknown): string {
  if (err && typeof err === "object" && "name" in err) {
    const name = String((err as { name: string }).name);
    if (name === "NotAllowedError" || name === "PermissionDeniedError") {
      return "Camera permission denied. Allow camera access in your browser bar and try again.";
    }
    if (name === "NotFoundError" || name === "DevicesNotFoundError") {
      return "No webcam found. Connect a camera or tap stickers manually below.";
    }
    if (name === "NotReadableError" || name === "TrackStartError") {
      return "Camera is in use by another application. Close the other app and try again.";
    }
  }
  return "Could not access camera. Check browser permissions or tap stickers manually.";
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
    async (deviceId?: string) => {
      const reqId = ++requestIdRef.current;
      stopStream();
      setError(null);

      if (
        typeof navigator === "undefined" ||
        !navigator.mediaDevices?.getUserMedia
      ) {
        setStatus("error");
        setError(
          "Camera API unavailable in this browser context (requires HTTPS or localhost). You can still tap stickers manually."
        );
        return;
      }

      setStatus("starting");
      try {
        const videoConstraint: MediaTrackConstraints = deviceId
          ? {
              deviceId: { exact: deviceId },
              width: { ideal: 1280 },
              height: { ideal: 720 },
            }
          : { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 } };

        const stream = await navigator.mediaDevices.getUserMedia({
          video: videoConstraint,
          audio: false,
        });

        // If unmounted, stopped, or superseded by a newer start(), immediately release hardware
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
        const trackDeviceId = currentTrack?.getSettings?.().deviceId ?? deviceId ?? "";
        setActiveDeviceId(trackDeviceId);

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
    start,
    stop,
    switchDevice,
  };
}
