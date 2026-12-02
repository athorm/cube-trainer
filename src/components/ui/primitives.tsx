"use client";

import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type HTMLAttributes,
  type ReactNode,
} from "react";
import { Check, ChevronDown } from "lucide-react";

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
      "bg-zinc-900/90 text-zinc-200 border border-white/10 hover:bg-zinc-800/90 hover:border-white/18 active:scale-[0.97]",
    primary:
      "bg-zinc-100 text-zinc-950 border border-white/20 hover:bg-white font-medium active:scale-[0.97]",
    ghost:
      "bg-transparent text-zinc-400 border border-transparent hover:text-zinc-100 hover:bg-white/[0.06] active:scale-[0.97]",
    danger:
      "bg-red-500/10 text-red-300 border border-red-500/25 hover:bg-red-500/20 active:scale-[0.97]",
  }[variant];

  const sizeClasses = {
    sm: "h-8 px-2.5 text-xs rounded-lg gap-1.5",
    md: "h-9 px-3.5 text-sm rounded-lg gap-2",
  }[size];

  return (
    <button
      type={type}
      className={`inline-flex items-center justify-center transition-[background-color,border-color,color,transform] duration-150 ease-out cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/25 disabled:opacity-40 disabled:cursor-not-allowed disabled:active:scale-100 ${variantClasses} ${sizeClasses} ${className}`}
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
      className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium transition-colors duration-150 ${toneClasses} ${className}`}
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
  const containerRef = useRef<HTMLDivElement | null>(null);
  const btnRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const [pill, setPill] = useState<{ left: number; width: number } | null>(null);

  const activeIdx = options.findIndex((o) => o.value === value);

  const measure = useCallback(() => {
    const btn = btnRefs.current[activeIdx];
    if (!btn) {
      setPill(null);
      return;
    }
    setPill({ left: btn.offsetLeft, width: btn.offsetWidth });
  }, [activeIdx]);

  useLayoutEffect(() => {
    measure();
  }, [measure, options.length]);

  useEffect(() => {
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [measure]);

  return (
    <div
      ref={containerRef}
      role="radiogroup"
      aria-label={ariaLabel}
      className="surface-inset relative inline-flex items-center rounded-lg p-1 gap-0.5"
    >
      {pill && pill.width > 0 && (
        <span
          aria-hidden="true"
          style={{
            transform: `translateX(${pill.left - 4}px)`,
            width: `${pill.width}px`,
          }}
          className="pointer-events-none absolute top-1 bottom-1 left-1 rounded-md bg-zinc-800/95 border border-white/12 shadow-[0_1px_2px_rgba(0,0,0,0.4),inset_0_1px_0_rgba(255,255,255,0.06)] transition-[transform,width] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none"
        />
      )}
      {options.map((option, idx) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            ref={(el) => {
              btnRefs.current[idx] = el;
            }}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={(e) => {
              onChange(option.value);
              e.currentTarget.blur();
            }}
            className={`relative z-10 px-3 py-1 text-xs font-medium rounded-md transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/25 ${
              active ? "text-zinc-100" : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

export interface SelectOption<T extends string = string> {
  value: T;
  label: string;
}

interface CustomSelectProps<T extends string = string> {
  id?: string;
  value: T;
  onChange: (value: T) => void;
  options: readonly SelectOption<T>[];
  ariaLabel: string;
  placeholder?: string;
  disabled?: boolean;
  size?: "sm" | "md";
  align?: "left" | "right";
  className?: string;
}

export function CustomSelect<T extends string = string>({
  id,
  value,
  onChange,
  options,
  ariaLabel,
  placeholder = "Select...",
  disabled = false,
  size = "sm",
  align = "left",
  className = "",
}: CustomSelectProps<T>) {
  const [open, setOpen] = useState(false);
  const [highlighted, setHighlighted] = useState(0);
  const listboxId = useId();
  const rootRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);

  const selectedIndex = options.findIndex((o) => o.value === value);
  const selected = selectedIndex >= 0 ? options[selectedIndex] : null;

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        setOpen(false);
        triggerRef.current?.blur();
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        setHighlighted((i) => (options.length ? (i + 1) % options.length : 0));
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setHighlighted((i) =>
          options.length ? (i - 1 + options.length) % options.length : 0
        );
      } else if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        const opt = options[highlighted];
        if (opt) {
          onChange(opt.value);
          setOpen(false);
          triggerRef.current?.blur();
        }
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [highlighted, onChange, open, options]);

  const heightCls = size === "md" ? "h-9 px-3 text-xs" : "h-8 px-2.5 text-xs";

  return (
    <div ref={rootRef} className={`relative inline-block ${className}`}>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        role="combobox"
        aria-label={ariaLabel}
        aria-controls={listboxId}
        aria-expanded={open}
        aria-haspopup="listbox"
        disabled={disabled}
        onClick={(e) => {
          if (disabled) return;
          setHighlighted(selectedIndex >= 0 ? selectedIndex : 0);
          setOpen((v) => !v);
          if (open) e.currentTarget.blur();
        }}
        className={`w-full inline-flex items-center justify-between gap-2 rounded-lg bg-zinc-900/90 border text-zinc-200 font-medium transition-[background-color,border-color,box-shadow] duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/25 disabled:opacity-40 disabled:cursor-not-allowed ${
          open
            ? "border-white/25 bg-zinc-800/90 shadow-[0_0_0_1px_rgba(255,255,255,0.06)]"
            : "border-white/10 hover:bg-zinc-800/80 hover:border-white/18"
        } ${heightCls}`}
      >
        <span className="truncate">{selected?.label ?? placeholder}</span>
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 text-zinc-400 transition-transform duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] ${
            open ? "rotate-180 text-zinc-200" : ""
          }`}
        />
      </button>

      {open && options.length > 0 && (
        <ul
          id={listboxId}
          role="listbox"
          aria-label={ariaLabel}
          className={`anim-popover absolute z-50 mt-1.5 min-w-full w-max max-w-[260px] max-h-60 overflow-y-auto rounded-xl bg-[#141418] border border-white/12 p-1 shadow-[0_14px_34px_rgba(0,0,0,0.6),inset_0_1px_0_rgba(255,255,255,0.06)] ${
            align === "right" ? "right-0 origin-top-right" : "left-0 origin-top-left"
          }`}
        >
          {options.map((opt, idx) => {
            const isSelected = opt.value === value;
            const isHighlighted = idx === highlighted;
            return (
              <li
                key={opt.value}
                role="option"
                aria-selected={isSelected}
                onMouseEnter={() => setHighlighted(idx)}
                onMouseDown={(e) => {
                  e.preventDefault();
                  onChange(opt.value);
                  setOpen(false);
                  triggerRef.current?.blur();
                }}
                className={`flex items-center justify-between gap-2.5 rounded-lg px-2.5 py-1.5 text-xs transition-colors duration-100 cursor-pointer select-none ${
                  isSelected
                    ? "bg-white/[0.1] text-zinc-100 font-medium"
                    : isHighlighted
                      ? "bg-white/[0.06] text-zinc-100"
                      : "text-zinc-300"
                }`}
              >
                <span className="truncate">{opt.label}</span>
                {isSelected && (
                  <Check className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
