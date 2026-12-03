import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  computeInspectionPenalty,
  isEditableTarget,
  useTimerMachine,
} from "@/hooks/useTimerMachine";

function fireKey(
  type: "keydown" | "keyup",
  code: string,
  init: KeyboardEventInit & { target?: EventTarget } = {}
) {
  const { target, ...rest } = init;
  const ev = new KeyboardEvent(type, { code, key: code === "Space" ? " " : code, bubbles: true, ...rest });
  if (target) {
    Object.defineProperty(ev, "target", { value: target });
  }
  window.dispatchEvent(ev);
}

describe("WCA timer state machine", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("computes inspection penalties accurately at 15s and 17s thresholds", () => {
    expect(computeInspectionPenalty(14999)).toBe("none");
    expect(computeInspectionPenalty(15000)).toBe("none");
    expect(computeInspectionPenalty(15001)).toBe("+2");
    expect(computeInspectionPenalty(17000)).toBe("+2");
    expect(computeInspectionPenalty(17001)).toBe("DNF");
  });

  it("identifies editable and interactive targets to ignore", () => {
    expect(isEditableTarget(document.createElement("input"))).toBe(true);
    expect(isEditableTarget(document.createElement("textarea"))).toBe(true);
    expect(isEditableTarget(document.createElement("select"))).toBe(true);
    expect(isEditableTarget(document.createElement("button"))).toBe(true);
    expect(isEditableTarget(document.createElement("div"))).toBe(false);
  });

  it("enforces hold delay, starts on release, stops on any key, and prevents immediate re-arm", () => {
    const onComplete = vi.fn();
    const { result } = renderHook(() =>
      useTimerMachine({ holdMs: 300, inspectionEnabled: false, onComplete })
    );

    // Releasing early does not start
    act(() => {
      fireKey("keydown", "Space");
      vi.advanceTimersByTime(150);
    });
    expect(result.current.phase).toBe("holding");
    act(() => {
      fireKey("keyup", "Space");
    });
    expect(result.current.phase).toBe("idle");
    expect(onComplete).not.toHaveBeenCalled();

    // Holding >= 300ms arms ready, releasing starts running
    act(() => {
      fireKey("keydown", "Space");
      vi.advanceTimersByTime(310);
    });
    expect(result.current.phase).toBe("ready");

    act(() => {
      fireKey("keyup", "Space");
    });
    expect(result.current.phase).toBe("running");

    // Run for 1250ms and stop with Space
    act(() => {
      vi.advanceTimersByTime(1250);
      fireKey("keydown", "Space");
    });
    expect(result.current.phase).toBe("stopped");
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(onComplete.mock.calls[0][0].penalty).toBe("none");
    expect(onComplete.mock.calls[0][0].timeMs).toBeGreaterThanOrEqual(1200);

    // Pressing Space within 300ms lockout must not arm timer
    act(() => {
      fireKey("keyup", "Space");
      vi.advanceTimersByTime(100);
      fireKey("keydown", "Space");
    });
    expect(result.current.phase).not.toBe("holding");
    expect(result.current.phase).not.toBe("ready");

    // After 300ms lockout passes, Space arms normally again
    act(() => {
      fireKey("keyup", "Space");
      vi.advanceTimersByTime(250);
      fireKey("keydown", "Space");
    });
    expect(result.current.phase).toBe("holding");
  });

  it("cancels running solve on Escape without saving and ignores input/modifier events", () => {
    const onComplete = vi.fn();
    const { result } = renderHook(() =>
      useTimerMachine({ holdMs: 0, inspectionEnabled: false, onComplete })
    );

    const input = document.createElement("input");
    act(() => {
      fireKey("keydown", "Space", { target: input });
    });
    expect(result.current.phase).toBe("idle");

    act(() => {
      fireKey("keydown", "Space", { ctrlKey: true });
    });
    expect(result.current.phase).toBe("idle");

    act(() => {
      fireKey("keydown", "Space");
      fireKey("keyup", "Space");
    });
    expect(result.current.phase).toBe("running");

    act(() => {
      fireKey("keydown", "Escape");
    });
    expect(result.current.phase).toBe("idle");
    expect(onComplete).not.toHaveBeenCalled();
  });

  it("handles 15s WCA inspection +2 and >17s automatic DNF", () => {
    const onComplete = vi.fn();
    const { result } = renderHook(() =>
      useTimerMachine({ holdMs: 300, inspectionEnabled: true, onComplete })
    );

    // Space press + release enters inspection
    act(() => {
      fireKey("keydown", "Space");
      fireKey("keyup", "Space");
    });
    expect(result.current.phase).toBe("inspection");

    // Wait 15.5s -> inspectionPenalty is "+2", then hold+release Space to start solve
    act(() => {
      vi.advanceTimersByTime(15500);
      fireKey("keydown", "Space");
      vi.advanceTimersByTime(310);
      fireKey("keyup", "Space");
    });
    expect(result.current.phase).toBe("running");

    act(() => {
      vi.advanceTimersByTime(1000);
      fireKey("keydown", "Space");
    });
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(onComplete.mock.calls[0][0].penalty).toBe("+2");

    // Wait out lockout, enter inspection again, exceed 17s -> auto DNF
    act(() => {
      fireKey("keyup", "Space");
      vi.advanceTimersByTime(350);
      fireKey("keydown", "Space");
      fireKey("keyup", "Space");
    });
    expect(result.current.phase).toBe("inspection");

    act(() => {
      vi.advanceTimersByTime(17100);
    });
    expect(onComplete).toHaveBeenCalledTimes(2);
    expect(onComplete.mock.calls[1][0]).toEqual({ timeMs: 0, penalty: "DNF" });
  });

  it("does not start inspection on stray Space keyup after stopping a solve or Ctrl+Space", () => {
    const onComplete = vi.fn();
    const { result } = renderHook(() =>
      useTimerMachine({ holdMs: 0, inspectionEnabled: true, onComplete })
    );

    // Ctrl+Space where Ctrl is released before Space must not start inspection
    act(() => {
      fireKey("keydown", "Space", { ctrlKey: true });
      fireKey("keyup", "Space", { ctrlKey: false });
    });
    expect(result.current.phase).toBe("idle");

    // Start inspection -> start solve -> hold Space >= 350ms to stop -> release Space
    act(() => {
      fireKey("keydown", "Space");
      fireKey("keyup", "Space");
      fireKey("keydown", "Space");
      fireKey("keyup", "Space");
    });
    expect(result.current.phase).toBe("running");

    act(() => {
      vi.advanceTimersByTime(500);
      fireKey("keydown", "Space"); // stops solve
      vi.advanceTimersByTime(400); // > 300ms STOP_LOCKOUT_MS while still holding stop key
      fireKey("keyup", "Space"); // releasing stop key must NOT trigger inspection
    });
    expect(result.current.phase).toBe("stopped");
  });

  it("cancels active running timer when enabled switches to false", () => {
    const onComplete = vi.fn();
    let enabled = true;
    const { result, rerender } = renderHook(() =>
      useTimerMachine({ holdMs: 0, inspectionEnabled: false, enabled, onComplete })
    );

    act(() => {
      fireKey("keydown", "Space");
      fireKey("keyup", "Space");
    });
    expect(result.current.phase).toBe("running");

    enabled = false;
    rerender();
    expect(result.current.phase).toBe("idle");

    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(result.current.elapsedMs).toBe(0);
    expect(onComplete).not.toHaveBeenCalled();
  });

  it("supports touch-hold arming, release-to-start, tap-to-stop, and cancelHold cleanly", () => {
    const onComplete = vi.fn();
    const { result } = renderHook(() =>
      useTimerMachine({ holdMs: 300, inspectionEnabled: false, onComplete })
    );

    // Touch hold interrupted (OS gesture / pointercancel) reverts cleanly to idle
    act(() => {
      result.current.pressDown();
      vi.advanceTimersByTime(150);
    });
    expect(result.current.phase).toBe("holding");
    act(() => {
      result.current.cancelHold();
    });
    expect(result.current.phase).toBe("idle");

    // Touch hold >= 300ms arms -> release starts -> tap stops
    act(() => {
      result.current.pressDown();
      vi.advanceTimersByTime(310);
    });
    expect(result.current.phase).toBe("ready");

    act(() => {
      result.current.pressUp();
    });
    expect(result.current.phase).toBe("running");

    act(() => {
      vi.advanceTimersByTime(950);
      result.current.pressDown();
    });
    expect(result.current.phase).toBe("stopped");
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(onComplete.mock.calls[0][0].timeMs).toBeGreaterThanOrEqual(900);
  });

  it("prevents default page scrolling on repeated Space keydown events while holding", () => {
    const onComplete = vi.fn();
    renderHook(() =>
      useTimerMachine({ holdMs: 300, inspectionEnabled: false, onComplete })
    );

    const repeatEv = new KeyboardEvent("keydown", {
      code: "Space",
      key: " ",
      repeat: true,
      bubbles: true,
      cancelable: true,
    });
    act(() => {
      window.dispatchEvent(repeatEv);
    });
    expect(repeatEv.defaultPrevented).toBe(true);
  });
});
