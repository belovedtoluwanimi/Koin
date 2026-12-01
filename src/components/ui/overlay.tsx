"use client";
import { Dialog as RDialog, DropdownMenu as RMenu } from "radix-ui";
import { X } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/utils";

export const Dialog = RDialog.Root;
export const DialogTrigger = RDialog.Trigger;
export const DialogClose = RDialog.Close;

/**
 * Modal that becomes a bottom sheet on phones. `side="right"` renders a drawer.
 */
export function DialogContent({
  title,
  description,
  children,
  className,
  side = "center",
  size = "md",
}: {
  title: string;
  description?: ReactNode;
  children: ReactNode;
  className?: string;
  side?: "center" | "right";
  size?: "sm" | "md" | "lg";
}) {
  const width = { sm: "sm:max-w-md", md: "sm:max-w-lg", lg: "sm:max-w-2xl" }[size];
  return (
    <RDialog.Portal>
      <RDialog.Overlay className="fixed inset-0 z-50 bg-ink/30 backdrop-blur-[2px] data-[state=open]:animate-fade-in" />
      <RDialog.Content
        className={cn(
          "fixed z-50 flex max-h-[92dvh] flex-col bg-surface shadow-pop focus:outline-none data-[state=open]:animate-rise",
          side === "center" &&
            cn("inset-x-0 bottom-0 rounded-t-xl sm:inset-x-auto sm:bottom-auto sm:left-1/2 sm:top-[12vh] sm:w-full sm:-translate-x-1/2 sm:rounded-xl", width),
          side === "right" && "inset-y-0 right-0 w-full max-w-md max-h-none rounded-none sm:rounded-l-xl",
          className,
        )}
      >
        <div className="flex items-start justify-between gap-4 border-b border-sand-200 px-5 py-4">
          <div>
            <RDialog.Title className="text-base font-semibold text-ink">{title}</RDialog.Title>
            {description ? (
              <RDialog.Description className="mt-0.5 text-[13px] text-sand-500">{description}</RDialog.Description>
            ) : (
              <RDialog.Description className="sr-only">{title}</RDialog.Description>
            )}
          </div>
          <RDialog.Close className="-mr-1 grid size-9 place-items-center rounded-md text-sand-500 hover:bg-sand-100 hover:text-ink" aria-label="Close">
            <X className="size-4" />
          </RDialog.Close>
        </div>
        <div className="overflow-y-auto px-5 py-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">{children}</div>
      </RDialog.Content>
    </RDialog.Portal>
  );
}

export const Menu = RMenu.Root;
export const MenuTrigger = RMenu.Trigger;

export function MenuContent({ className, align = "end", ...props }: ComponentProps<typeof RMenu.Content>) {
  return (
    <RMenu.Portal>
      <RMenu.Content
        align={align}
        sideOffset={6}
        className={cn("z-50 min-w-48 rounded-lg border border-sand-200 bg-surface p-1 shadow-pop data-[state=open]:animate-fade-in", className)}
        {...props}
      />
    </RMenu.Portal>
  );
}

export function MenuItem({ className, destructive, ...props }: ComponentProps<typeof RMenu.Item> & { destructive?: boolean }) {
  return (
    <RMenu.Item
      className={cn(
        "flex h-9 cursor-pointer select-none items-center gap-2.5 rounded-md px-2.5 text-sm text-sand-800 outline-none data-[highlighted]:bg-sand-100 data-[disabled]:opacity-50 [&_svg]:size-4 [&_svg]:text-sand-500",
        destructive && "text-danger data-[highlighted]:bg-danger-soft [&_svg]:text-danger",
        className,
      )}
      {...props}
    />
  );
}

export function MenuLabel({ className, ...props }: ComponentProps<typeof RMenu.Label>) {
  return <RMenu.Label className={cn("px-2.5 pb-1 pt-2 text-xs font-medium text-sand-500", className)} {...props} />;
}
export function MenuSeparator() {
  return <RMenu.Separator className="my-1 h-px bg-sand-200" />;
}
