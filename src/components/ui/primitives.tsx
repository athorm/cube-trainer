"use client";

import type { ButtonHTMLAttributes, HTMLAttributes, ReactNode } from "react";

export function SurfaceCard({
  className = "",
  children,
  ...rest
}: HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={`surface-card rounded-xl ${className}`} {...rest}>
      {children}
    </div>
  );
}

interface ActionButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "default" | "primary" | "ghost" | "danger";
  size?: "sm" | "md";
}

export function ActionButton({
  variant = "default",
  size = "md",
  className = "",
  type = "button",
  ...rest
}: ActionButtonProps) {
  const variantClasses = {
    default:
      "bg-zinc-900/90 text-zinc-200 border border-white/10 hover:bg-zinc-800/90 hover:border-white/15 active:scale-[0.99]",
    primary:
      "bg-zinc-100 text-zinc-950 border border-white/20 hover:bg-white font-medium active:scale-[0.99]",
    ghost:
      "bg-transparent text-zinc-400 border border-transparent hover:text-zinc-100 hover:bg-white/5",
    danger:
      "bg-red-500/10 text-red-300 border border-red-500/25 hover:bg-red-500/20",
  }[variant];

  const sizeClasses = {
    sm: "h-8 px-2.5 text-xs rounded-lg gap-1.5",
    md: "h-9 px-3.5 text-sm rounded-lg gap-2",
  }[size];

  return (
    <button
      type={type}
      className={`inline-flex items-center justify-center transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${variantClasses} ${sizeClasses} ${className}`}
      {...rest}
    />
  );
}

interface StatusBadgeProps {
  tone?: "neutral" | "amber" | "emerald" | "red";
  children: ReactNode;
  className?: string;
}

export function StatusBadge({
  tone = "neutral",
  children,
  className = "",
}: StatusBadgeProps) {
  const toneClasses = {
    neutral: "bg-white/[0.06] text-zinc-300 border-white/10",
    amber: "bg-amber-500/15 text-amber-300 border-amber-500/25",
    emerald: "bg-emerald-500/15 text-emerald-300 border-emerald-500/25",
    red: "bg-red-500/15 text-red-300 border-red-500/25",
  }[tone];

  return (
    <span
      className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium ${toneClasses} ${className}`}
    >
      {children}
    </span>
  );
}

interface SegmentedOption<T extends string> {
  value: T;
  label: string;
}

interface SegmentedControlProps<T extends string> {
  value: T;
  onChange: (value: T) => void;
  options: readonly SegmentedOption<T>[];
  ariaLabel: string;
}

export function SegmentedControl<T extends string>({
  value,
  onChange,
  options,
  ariaLabel,
}: SegmentedControlProps<T>) {
  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      className="surface-inset inline-flex items-center rounded-lg p-1 gap-0.5"
    >
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={(e) => {
              onChange(option.value);
              e.currentTarget.blur();
            }}
            className={`px-3 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
              active
                ? "bg-zinc-800 text-zinc-100 shadow-sm border border-white/10"
                : "text-zinc-400 hover:text-zinc-200 border border-transparent"
            }`}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
