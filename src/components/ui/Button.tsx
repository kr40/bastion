import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";

type Variant = "primary" | "secondary" | "quiet";
type Size = "md" | "lg";

const base =
  "btn inline-flex max-w-full items-center justify-center gap-2 rounded-control font-sans font-semibold whitespace-nowrap transition-[background-color,border-color,color,transform,filter] duration-150 active:translate-y-px disabled:pointer-events-none disabled:opacity-50";

const variants: Record<Variant, string> = {
  // The one brass action on a screen.
  primary: "bg-brass text-brass-ink hover:brightness-[1.06] shadow-[0_1px_0_rgb(255_255_255/0.35)_inset,0_1px_2px_rgb(0_0_0/0.22)]",
  secondary: "border border-line-strong bg-surface text-ink hover:border-ink-soft hover:bg-surface-sunk/60",
  quiet: "text-ink-soft hover:text-ink hover:bg-surface-sunk",
};

const sizes: Record<Size, string> = {
  md: "h-10 px-4 text-small",
  lg: "btn-lg h-12 px-6 text-body",
};

interface Common {
  variant?: Variant;
  size?: Size;
  icon?: ReactNode;
  children: ReactNode;
  className?: string;
}

export function Button({
  variant = "secondary",
  size = "md",
  icon,
  children,
  className = "",
  ...rest
}: Common & Omit<ComponentProps<"button">, "children">) {
  return (
    <button className={`${base} ${variants[variant]} ${sizes[size]} ${className}`} {...rest}>
      {icon}
      {children}
    </button>
  );
}

export function ButtonLink({
  variant = "secondary",
  size = "md",
  icon,
  children,
  className = "",
  ...rest
}: Common & Omit<ComponentProps<typeof Link>, "children">) {
  return (
    <Link className={`${base} ${variants[variant]} ${sizes[size]} ${className}`} {...rest}>
      {icon}
      {children}
    </Link>
  );
}
