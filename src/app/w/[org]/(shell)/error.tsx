"use client";
import { RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function WorkspaceError({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="mx-auto max-w-md py-20 text-center">
      <h1 className="text-xl font-semibold">We couldn&apos;t load this page.</h1>
      <p className="mt-2 text-sm text-sand-600">Something went wrong on our side. Your data is safe — please try again.</p>
      <Button className="mt-6" variant="secondary" onClick={reset}>
        <RotateCcw /> Try again
      </Button>
    </div>
  );
}
