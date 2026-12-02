import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { CaseDiagramSvg } from "@/components/cube/CaseDiagramSvg";
import { getAlgCaseById } from "@/data/algs";

describe("CaseDiagramSvg", () => {
  it("renders pure SVG without mounting any twisty-player WebGL element for OLL, PLL, and F2L", () => {
    for (const id of ["oll-21", "oll-eoll-line", "pll-t", "f2l-01"]) {
      const algCase = getAlgCaseById(id);
      expect(algCase).toBeDefined();
      const { container } = render(<CaseDiagramSvg algCase={algCase!} />);
      expect(container.querySelector("svg")).not.toBeNull();
      expect(container.querySelector("twisty-player")).toBeNull();
    }
  });

  it("matches TwistyPlayer z2 WCA chirality (R=Orange, L=Red) on PLL diagrams", () => {
    // On a solved U-layer with z2 (Yellow U, Green F), R is Orange (#f97316) and L is Red (#ef4444).
    // On H perm (only opposite edges swap), corners stay on their home faces:
    // L0 (left top bar) is Red (#ef4444), R2 (right top bar) is Orange (#f97316).
    const hPerm = getAlgCaseById("pll-h")!;
    const { container } = render(<CaseDiagramSvg algCase={hPerm} />);
    const rects = Array.from(container.querySelectorAll("rect"));
    // Left bars are at x="4", Right bars are at x="95"
    const leftTopCorner = rects.find((r) => r.getAttribute("x") === "4");
    const rightTopCorner = rects.find((r) => r.getAttribute("x") === "95");
    expect(leftTopCorner?.getAttribute("fill")).toBe("#ef4444");
    expect(rightTopCorner?.getAttribute("fill")).toBe("#f97316");
  });

  it("derives F2L target slot colors dynamically from rotated setup state (e.g. f2l-06 with d move)", () => {
    const f2l06 = getAlgCaseById("f2l-06")!;
    const { container } = render(<CaseDiagramSvg algCase={f2l06} />);
    const fills = Array.from(container.querySelectorAll("polygon")).map((p) =>
      p.getAttribute("fill")
    );
    // f2l-06 has a d move, so its target FR slot is between Orange (R) and Blue (B);
    // Blue (#3b82f6) must be highlighted on the target pair, not muted to gray.
    expect(fills.filter((f) => f === "#3b82f6").length).toBeGreaterThanOrEqual(2);
  });
});
