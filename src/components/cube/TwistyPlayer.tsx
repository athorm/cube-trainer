"use client";

import dynamic from "next/dynamic";
import type { TwistyPlayerProps } from "./TwistyPlayerInner";

export type { TwistyPlayerProps };

export const TwistyPlayer = dynamic(() => import("./TwistyPlayerInner"), {
  ssr: false,
  loading: () => (
    <div className="h-full w-full rounded-lg bg-zinc-900/60 border border-white/[0.06]" />
  ),
});
