import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { CalibrationModal } from "@/components/scanner/CalibrationModal";
import {
  buildShot1U9,
  computeScannerMatch,
  nextOllFromShot2OnManualEdit,
} from "@/components/scanner/scannerHelpers";
import type { CubeColorName } from "@/lib/vision/color";

describe("Phase 2 review fix regressions", () => {
  it("CalibrationModal restarts at Step 1 when reopened and docks right without blurring the webcam", () => {
    const sampleCenters = vi.fn(() => ({
      U: { l: 80, a: 0, b: 60 },
      F: { l: 55, a: -40, b: 30 },
      R: { l: 65, a: 45, b: 55 },
    }));
    const onSave = vi.fn();
    const onClose = vi.fn();

    const { rerender } = render(
      <CalibrationModal
        open={true}
        currentCalibration={null}
        cameraActive={true}
        sampleCenters={sampleCenters}
        onSave={onSave}
        onReset={vi.fn()}
        onClose={onClose}
      />
    );

    const dialog = screen.getByRole("dialog", { name: "Color calibration" });
    // Right-docked without blur over left webcam stage (Important #6)
    expect(dialog.className).toContain("justify-end");
    expect(dialog.className).not.toContain("backdrop-blur");

    // Complete Step 1 -> Step 2 -> Save
    fireEvent.click(screen.getByRole("button", { name: "Capture step 1" }));
    expect(screen.getByText(/Step 2 of 2/i)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Capture & save" }));
    expect(onSave).toHaveBeenCalledTimes(1);

    // Close and reopen -> must reset to Step 1 (Important #3)
    rerender(
      <CalibrationModal
        open={false}
        currentCalibration={null}
        cameraActive={true}
        sampleCenters={sampleCenters}
        onSave={onSave}
        onReset={vi.fn()}
        onClose={onClose}
      />
    );
    rerender(
      <CalibrationModal
        open={true}
        currentCalibration={null}
        cameraActive={true}
        sampleCenters={sampleCenters}
        onSave={onSave}
        onReset={vi.fn()}
        onClose={onClose}
      />
    );
    expect(screen.getByText(/Step 1 of 2/i)).toBeTruthy();
  });

  it("forces U4 center to yellow on OLL Shot 1 capture even under glare (Important #5)", () => {
    const sampled: Record<string, { color: CubeColorName }> = {};
    for (let i = 0; i < 9; i++) {
      sampled[`U${i}`] = { color: i === 4 ? "white" : "green" };
    }
    const u9 = buildShot1U9(sampled);
    expect(u9[4]).toBe("yellow");
  });

  it("suppresses stale hybrid OLL match while waiting for Shot 2 (Important #4)", () => {
    const sune = {
      u9: [
        "green", "yellow", "green",
        "yellow", "yellow", "yellow",
        "yellow", "yellow", "green",
      ] as CubeColorName[],
      frontTop3: ["green", "green", "yellow"] as [CubeColorName, CubeColorName, CubeColorName],
      rightTop3: ["green", "green", "yellow"] as [CubeColorName, CubeColorName, CubeColorName],
      backTop3: ["green", "green", "yellow"] as [CubeColorName, CubeColorName, CubeColorName],
      leftTop3: ["green", "green", "green"] as [CubeColorName, CubeColorName, CubeColorName],
    };

    // While waiting for Shot 2 (ollStep === 2 && !ollLocked), must return null
    expect(
      computeScannerMatch({
        mode: "OLL",
        lookMode: "full",
        ollStep: 2,
        ollLocked: false,
        ollFromShot2: false,
        ollEollMatch: null,
        pllStickers: {
          frontTop3: ["green", "green", "green"],
          rightTop3: ["orange", "orange", "orange"],
        },
        ollStickers: sune,
      })
    ).toBeNull();

    // Once Shot 2 locks, returns exact match
    const lockedMatch = computeScannerMatch({
      mode: "OLL",
      lookMode: "full",
      ollStep: 2,
      ollLocked: true,
      ollFromShot2: true,
      ollEollMatch: null,
      pllStickers: {
        frontTop3: ["green", "green", "green"],
        rightTop3: ["orange", "orange", "orange"],
      },
      ollStickers: sune,
    });
    expect(lockedMatch?.algCase.id).toBe("oll-27");
  });

  it("preserves ollFromShot2=true when user fixes a sticker after a 2-shot OLL scan (Critical #2)", () => {
    expect(nextOllFromShot2OnManualEdit(true)).toBe(true);
    expect(nextOllFromShot2OnManualEdit(false)).toBe(false);
  });
});
