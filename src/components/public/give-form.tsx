"use client";
import { Lock } from "lucide-react";
import { useActionState, useEffect, useState } from "react";
import { startGiftAction } from "@/app/c/[slug]/actions";
import { Field, FormMessage, Input, Select, SubmitButton } from "@/components/ui/form";

const QUICK = [1_000, 5_000, 10_000, 50_000];

export function GiveForm({ slug, funds, fund }: { slug: string; funds: { id: string; name: string; description: string | null }[]; fund?: string }) {
  const [state, action] = useActionState(startGiftAction, undefined);
  const [amount, setAmount] = useState("");
  const [fundId, setFundId] = useState(funds.some((f) => f.id === fund) ? fund! : funds[0]!.id);
  const url = state?.ok ? (state.data as { url?: string } | undefined)?.url : undefined;
  useEffect(() => {
    if (url) window.location.assign(url);
  }, [url]);
  const fe = state?.fieldErrors;
  const chosen = funds.find((f) => f.id === fundId);
  return (
    <form action={action} className="relative flex flex-col gap-5" noValidate>
      <input type="hidden" name="slug" value={slug} />
      <div aria-hidden className="absolute -left-[9999px] h-px w-px overflow-hidden">
        <label>
          Leave this empty
          <input type="text" name="website" tabIndex={-1} autoComplete="off" />
        </label>
      </div>
      <FormMessage state={state} />
      <Field label="Giving to" error={fe?.fundId} hint={chosen?.description ?? undefined}>
        {(p) => (
          <Select {...p} name="fundId" value={fundId} onChange={(e) => setFundId(e.target.value)} className="h-12 text-base">
            {funds.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <Field label="Amount (₦)" error={fe?.amount}>
        {(p) => (
          <Input
            {...p}
            name="amount"
            inputMode="decimal"
            required
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className="h-12 text-lg tabular"
            placeholder="e.g. 10,000"
            autoComplete="off"
          />
        )}
      </Field>
      <div className="-mt-2 flex flex-wrap gap-2">
        {QUICK.map((n) => (
          <button
            key={n}
            type="button"
            onClick={() => setAmount(String(n))}
            className="rounded-full border border-sand-200 bg-surface px-3.5 py-1.5 text-[14px] font-medium text-sand-700 hover:border-emerald-500 hover:text-emerald-700"
          >
            ₦{n.toLocaleString("en-NG")}
          </button>
        ))}
      </div>
      <Field label="Your name" error={fe?.name}>
        {(p) => <Input {...p} name="name" required autoComplete="name" className="h-12 text-base" />}
      </Field>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Email" error={fe?.email} hint="For your receipt.">
          {(p) => <Input {...p} name="email" type="email" required autoComplete="email" className="h-12 text-base" />}
        </Field>
        <Field label="Phone" optional error={fe?.phone}>
          {(p) => <Input {...p} name="phone" type="tel" autoComplete="tel" className="h-12 text-base" />}
        </Field>
      </div>
      <SubmitButton size="lg" className="h-12 text-base" disabled={!!url}>
        {url ? "Taking you to Paystack…" : "Continue to payment"}
      </SubmitButton>
      <p className="flex items-center justify-center gap-1.5 text-center text-[13px] text-sand-500">
        <Lock className="size-3.5" /> You&apos;ll pay securely on Paystack. Card, bank transfer and USSD are accepted.
      </p>
    </form>
  );
}
