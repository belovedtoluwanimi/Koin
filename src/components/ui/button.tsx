import { LoaderCircle } from "lucide-react";
import { Slot } from "radix-ui";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

const variants = {
  primary: "bg-emerald-600 text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.12)] hover:bg-emerald-700 active:bg-emerald-800",
  dark: "bg-ink text-ivory hover:bg-ink-soft",
  secondary: "bg-surface text-ink border border-sand-200 shadow-card hover:bg-sand-100 hover:border-sand-300",
  ghost: "text-sand-700 hover:bg-sand-100 hover:text-ink",
  subtle: "bg-emerald-50 text-emerald-700 hover:bg-emerald-100",
  danger: "bg-surface text-danger border border-sand-200 hover:bg-danger-soft hover:border-danger/30",
  link: "text-emerald-700 underline-offset-4 hover:underline px-0 h-auto",
};
const sizes = {
  sm: "h-8 px-3 text-[13px] gap-1.5 rounded-sm",
  md: "h-10 px-4 text-sm gap-2 rounded-md",
  lg: "h-12 px-6 text-[15px] gap-2 rounded-lg",
  icon: "size-9 rounded-md",
  "icon-sm": "size-8 rounded-sm",
};

export type ButtonProps = ComponentProps<"button"> & {
  variant?: keyof typeof variants;
  size?: keyof typeof sizes;
  asChild?: boolean;
  /** Working: shows a spinner (in place of the button's icon), disables it and tells screen readers it's busy. */
  loading?: boolean;
};

export function Button({ className, variant = "primary", size = "md", asChild, type, loading, disabled, children, ...props }: ButtonProps) {
  const Comp = asChild ? Slot.Root : "button";
  const busy = !!loading && !asChild;
  return (
    <Comp
      type={asChild ? undefined : (type ?? "button")}
      className={cn(
        "inline-flex shrink-0 select-none items-center justify-center whitespace-nowrap font-medium transition-[background-color,border-color,color,box-shadow,transform] duration-150 active:translate-y-px disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0",
        variants[variant],
        sizes[size],
        busy && "cursor-progress disabled:opacity-70 [&>svg:not([data-spinner])]:hidden",
        className,
      )}
      disabled={asChild ? disabled : disabled || busy}
      aria-busy={busy || undefined}
      {...props}
    >
      {busy ? (
        <>
          <LoaderCircle data-spinner="" className="animate-spin" aria-hidden />
          {children}
        </>
      ) : (
        children
      )}
    </Comp>
  );
}
