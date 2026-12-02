"use client";

import { SegmentedControl } from "@/components/ui/primitives";
import type {
  F2lCornerPose,
  F2lCornerSlot,
  F2lEdgePose,
  F2lEdgeSlot,
} from "@/lib/cube/fingerprints";

interface F2lPieceEditorProps {
  corner: F2lCornerPose;
  edge: F2lEdgePose;
  onChangeCorner: (next: F2lCornerPose) => void;
  onChangeEdge: (next: F2lEdgePose) => void;
}

const CORNER_SLOTS: { value: F2lCornerSlot; label: string }[] = [
  { value: "UFR", label: "UFR" },
  { value: "UFL", label: "UFL" },
  { value: "UBL", label: "UBL" },
  { value: "UBR", label: "UBR" },
  { value: "DFR", label: "FR slot" },
];

const CORNER_ORIS: { value: string; label: string }[] = [
  { value: "0", label: "White U/D" },
  { value: "1", label: "White CW" },
  { value: "2", label: "White CCW" },
];

const EDGE_SLOTS: { value: F2lEdgeSlot; label: string }[] = [
  { value: "UF", label: "UF" },
  { value: "UR", label: "UR" },
  { value: "UB", label: "UB" },
  { value: "UL", label: "UL" },
  { value: "FR", label: "FR slot" },
];

const EDGE_ORIS: { value: string; label: string }[] = [
  { value: "0", label: "Front-match" },
  { value: "1", label: "Flipped" },
];

export function F2lPieceEditor({
  corner,
  edge,
  onChangeCorner,
  onChangeEdge,
}: F2lPieceEditorProps) {
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-zinc-300">
          FR Pair (auto-detected or adjust)
        </span>
        <span className="font-mono text-[11px] text-zinc-500">
          {corner.slot}:{corner.ori} | {edge.slot}:{edge.ori}
        </span>
      </div>

      {/* FR Corner */}
      <div className="space-y-2">
        <div className="text-[11px] text-zinc-400">FR Corner (White + Front + Right)</div>
        <div className="flex flex-wrap gap-2" data-testid="f2l-corner-slot">
          <SegmentedControl<F2lCornerSlot>
            ariaLabel="FR corner position"
            value={corner.slot}
            onChange={(slot) => onChangeCorner({ ...corner, slot })}
            options={CORNER_SLOTS}
          />
        </div>
        <div data-testid="f2l-corner-ori">
          <SegmentedControl<string>
            ariaLabel="FR corner orientation"
            value={String(corner.ori)}
            onChange={(v) =>
              onChangeCorner({ ...corner, ori: Number(v) as 0 | 1 | 2 })
            }
            options={CORNER_ORIS}
          />
        </div>
      </div>

      {/* FR Edge */}
      <div className="space-y-2 pt-1 border-t border-white/[0.07]">
        <div className="text-[11px] text-zinc-400">FR Edge (Front + Right)</div>
        <div className="flex flex-wrap gap-2" data-testid="f2l-edge-slot">
          <SegmentedControl<F2lEdgeSlot>
            ariaLabel="FR edge position"
            value={edge.slot}
            onChange={(slot) => onChangeEdge({ ...edge, slot })}
            options={EDGE_SLOTS}
          />
        </div>
        <div data-testid="f2l-edge-ori">
          <SegmentedControl<string>
            ariaLabel="FR edge orientation"
            value={String(edge.ori)}
            onChange={(v) => onChangeEdge({ ...edge, ori: Number(v) as 0 | 1 })}
            options={EDGE_ORIS}
          />
        </div>
      </div>
    </div>
  );
}
