"use client";
import { HandCoins, Pencil, Plus, Trash2, Wallet } from "lucide-react";
import { useActionState, useState, useTransition, type ComponentProps } from "react";
import { deleteGiftAction, recordBatchAction, recordGiftAction, saveFundAction } from "@/app/w/[org]/(shell)/giving/actions";
import { PersonPicker } from "@/components/app/person-picker";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, FormMessage, Input, Select, SubmitButton, Textarea } from "@/components/ui/form";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/overlay";
import { toast, withToast } from "@/components/ui/toast";
import { DONATION_METHODS, label } from "@/lib/constants";
import { CURRENCIES, formatMoney, parseAmount } from "@/lib/money";

type Fund = { id: string; name: string; isActive: boolean; description?: string | null };

function CurrencySelect(props: ComponentProps<"select">) {
  return (
    <Select {...props} name="currency" defaultValue={props.defaultValue ?? "NGN"}>
      {CURRENCIES.map((c) => (
        <option key={c}>{c}</option>
      ))}
    </Select>
  );
}

function MethodSelect(props: ComponentProps<"select">) {
  return (
    <Select {...props} name="method" defaultValue={props.defaultValue ?? "transfer"}>
      {DONATION_METHODS.filter((m) => m !== "online").map((m) => (
        <option key={m} value={m}>
          {label(m)}
        </option>
      ))}
    </Select>
  );
}

function GiftForm({ slug, funds, today, person }: { slug: string; funds: Fund[]; today: string; person?: { id: string; name: string; detail: string } | null }) {
  const [state, action] = useActionState(withToast(recordGiftAction.bind(null, slug)), undefined);
  if (state?.ok) return <FormMessage state={state} />;
  const fe = state?.fieldErrors;
  return (
    <form action={action} className="flex flex-col gap-4">
      <FormMessage state={state} />
      <PersonPicker slug={slug} name="personId" label="Giver (leave empty for anonymous)" initial={person} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Fund" error={fe?.fundId}>
          {(p) => (
            <Select {...p} name="fundId" required defaultValue={funds[0]?.id}>
              {funds.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Amount" error={fe?.amount}>
          {(p) => <Input {...p} name="amount" inputMode="decimal" placeholder="25,000" required className="tabular" />}
        </Field>
        <Field label="Method">{(p) => <MethodSelect {...p} />}</Field>
        <Field label="Currency">{(p) => <CurrencySelect {...p} />}</Field>
        <Field label="Received on" error={fe?.receivedAt}>
          {(p) => <Input {...p} name="receivedAt" type="date" defaultValue={today} max={today} required />}
        </Field>
        <Field label="Reference" optional hint="Bank or POS reference.">
          {(p) => <Input {...p} name="reference" />}
        </Field>
      </div>
      <Field label="Note" optional>
        {(p) => <Textarea {...p} name="note" rows={2} />}
      </Field>
      <SubmitButton>Record gift</SubmitButton>
    </form>
  );
}

export function RecordGiftButton({ slug, funds, today, person }: { slug: string; funds: Fund[]; today: string; person?: { id: string; name: string; detail: string } | null }) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button>
          <HandCoins /> Record gift
        </Button>
      </DialogTrigger>
      <DialogContent title="Record a gift" description="Tithes, offerings and pledges received by cash, transfer or card." size="lg">
        <GiftForm slug={slug} funds={funds} today={today} person={person} />
      </DialogContent>
    </Dialog>
  );
}

function BatchForm({ slug, funds, today }: { slug: string; funds: Fund[]; today: string }) {
  const [state, action] = useActionState(withToast(recordBatchAction.bind(null, slug)), undefined);
  const [values, setValues] = useState<Record<string, string>>({});
  if (state?.ok) return <FormMessage state={state} />;
  const total = Object.values(values).reduce((s, v) => s + (parseAmount(v) ?? 0), 0);
  return (
    <form action={action} className="flex flex-col gap-4">
      <FormMessage state={state} />
      <div className="grid grid-cols-2 gap-4">
        <Field label="Service date">{(p) => <Input {...p} name="receivedAt" type="date" defaultValue={today} max={today} required />}</Field>
        <Field label="Counted as">{(p) => <MethodSelect {...p} defaultValue="cash" />}</Field>
      </div>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-[13px] font-medium text-sand-700">Totals per fund</legend>
        {funds.map((f) => (
          <label key={f.id} className="flex items-center gap-3">
            <span className="w-28 shrink-0 text-sm text-sand-700">{f.name}</span>
            <Input
              name={`amount_${f.id}`}
              inputMode="decimal"
              placeholder="0"
              aria-label={`${f.name} total`}
              aria-invalid={state?.fieldErrors?.[`amount_${f.id}`] ? true : undefined}
              value={values[f.id] ?? ""}
              onChange={(e) => setValues((v) => ({ ...v, [f.id]: e.target.value }))}
              className="tabular"
            />
          </label>
        ))}
      </fieldset>
      <input type="hidden" name="currency" value="NGN" />
      <Field label="Note" optional>
        {(p) => <Input {...p} name="note" placeholder="Second Service offering" />}
      </Field>
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-sand-600">
          Total <span className="text-lg font-semibold text-ink tabular">{formatMoney(total)}</span>
        </p>
        <SubmitButton>Record offering</SubmitButton>
      </div>
    </form>
  );
}

export function OfferingBatchButton({ slug, funds, today }: { slug: string; funds: Fund[]; today: string }) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="secondary">
          <Wallet /> Sunday offering
        </Button>
      </DialogTrigger>
      <DialogContent title="Record a Sunday offering" description="Anonymous totals counted after the service." size="sm">
        <BatchForm slug={slug} funds={funds} today={today} />
      </DialogContent>
    </Dialog>
  );
}

function FundForm({ slug, fund }: { slug: string; fund?: Fund }) {
  const [state, action] = useActionState(withToast(saveFundAction.bind(null, slug, fund?.id ?? null)), undefined);
  if (state?.ok) return <FormMessage state={state} />;
  return (
    <form action={action} className="flex flex-col gap-4">
      <FormMessage state={state} />
      <Field label="Fund name" error={state?.fieldErrors?.name}>
        {(p) => <Input {...p} name="name" defaultValue={fund?.name} placeholder="Youth Camp" required />}
      </Field>
      <Field label="Description" optional>
        {(p) => <Input {...p} name="description" defaultValue={fund?.description ?? ""} />}
      </Field>
      {fund && <Checkbox name="isActive" defaultChecked={fund.isActive} label="Accepting gifts" description="Inactive funds are hidden when recording gifts." />}
      <SubmitButton>{fund ? "Save fund" : "Add fund"}</SubmitButton>
    </form>
  );
}

export function FundButton({ slug, fund }: { slug: string; fund?: Fund }) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        {fund ? (
          <Button size="icon-sm" variant="ghost" aria-label={`Edit ${fund.name}`}>
            <Pencil />
          </Button>
        ) : (
          <Button size="sm" variant="secondary">
            <Plus /> Add fund
          </Button>
        )}
      </DialogTrigger>
      <DialogContent title={fund ? "Edit fund" : "Add a fund"} size="sm">
        <FundForm slug={slug} fund={fund} />
      </DialogContent>
    </Dialog>
  );
}

export function DeleteGiftButton({ slug, id, description }: { slug: string; id: string; description: string }) {
  const [pending, start] = useTransition();
  const [confirm, setConfirm] = useState(false);
  return confirm ? (
    <span className="flex items-center gap-1">
      <Button
        size="sm"
        variant="danger"
        loading={pending}
        onClick={() =>
          start(async () => {
            const r = await deleteGiftAction(slug, id);
            if (r?.error) toast(r.error, "error");
            else toast("Gift deleted.");
          })
        }
      >
        Delete
      </Button>
      <Button size="sm" variant="ghost" onClick={() => setConfirm(false)}>
        Keep
      </Button>
    </span>
  ) : (
    <Button size="icon-sm" variant="ghost" aria-label={`Delete ${description}`} onClick={() => setConfirm(true)}>
      <Trash2 />
    </Button>
  );
}
