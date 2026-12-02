import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useWebcam } from "@/hooks/useWebcam";

describe("useWebcam hook", () => {
  const originalMediaDevices = navigator.mediaDevices;

  afterEach(() => {
    Object.defineProperty(navigator, "mediaDevices", {
      value: originalMediaDevices,
      configurable: true,
    });
    vi.restoreAllMocks();
  });

  it("acquires a stream and stops every MediaStreamTrack on unmount", async () => {
    const stopTrack = vi.fn();
    const fakeStream = {
      getTracks: () => [{ stop: stopTrack }],
      getVideoTracks: () => [{ getSettings: () => ({ deviceId: "cam-1" }), stop: stopTrack }],
    } as unknown as MediaStream;

    Object.defineProperty(navigator, "mediaDevices", {
      value: {
        getUserMedia: vi.fn().mockResolvedValue(fakeStream),
        enumerateDevices: vi.fn().mockResolvedValue([
          { kind: "videoinput", deviceId: "cam-1", label: "USB Webcam" },
        ]),
      },
      configurable: true,
    });

    const { result, unmount } = renderHook(() => useWebcam());
    await act(async () => {
      await result.current.start();
    });

    expect(result.current.status).toBe("active");
    expect(result.current.error).toBeNull();
    expect(result.current.devices).toHaveLength(1);

    unmount();
    expect(stopTrack).toHaveBeenCalledTimes(1);
  });

  it("reports an actionable permission error when camera access is denied", async () => {
    const denied = Object.assign(new Error("Permission denied"), {
      name: "NotAllowedError",
    });
    Object.defineProperty(navigator, "mediaDevices", {
      value: {
        getUserMedia: vi.fn().mockRejectedValue(denied),
        enumerateDevices: vi.fn().mockResolvedValue([]),
      },
      configurable: true,
    });

    const { result } = renderHook(() => useWebcam());
    await act(async () => {
      await result.current.start();
    });

    expect(result.current.status).toBe("error");
    expect(result.current.error).toMatch(/permission/i);
  });

  it("handles missing navigator.mediaDevices cleanly without throwing", async () => {
    Object.defineProperty(navigator, "mediaDevices", {
      value: undefined,
      configurable: true,
    });

    const { result } = renderHook(() => useWebcam());
    await act(async () => {
      await result.current.start();
    });

    expect(result.current.status).toBe("error");
    expect(result.current.error).toMatch(/camera/i);
  });

  it("stops tracks if getUserMedia resolves after unmount or stop() cancellation", async () => {
    const stopTrack = vi.fn();
    let resolveStream!: (stream: MediaStream) => void;
    const pendingPromise = new Promise<MediaStream>((resolve) => {
      resolveStream = resolve;
    });

    Object.defineProperty(navigator, "mediaDevices", {
      value: {
        getUserMedia: vi.fn().mockReturnValue(pendingPromise),
        enumerateDevices: vi.fn().mockResolvedValue([]),
      },
      configurable: true,
    });

    const { result, unmount } = renderHook(() => useWebcam());
    act(() => {
      void result.current.start();
    });
    expect(result.current.status).toBe("starting");

    // Unmount BEFORE getUserMedia resolves
    unmount();

    await act(async () => {
      resolveStream({
        getTracks: () => [{ stop: stopTrack }],
        getVideoTracks: () => [{ getSettings: () => ({}), stop: stopTrack }],
      } as unknown as MediaStream);
      await pendingPromise;
    });

    expect(stopTrack).toHaveBeenCalledTimes(1);
  });
});
