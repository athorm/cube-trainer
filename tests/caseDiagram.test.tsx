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
});
