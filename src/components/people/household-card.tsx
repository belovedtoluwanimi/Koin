"use client";
import { House, MapPin, Pencil, Plus, UserMinus, UserPlus } from "lucide-react";
import Link from "next/link";
import { useActionState, useState, useTransition, type ComponentProps } from "react";
import {
  addHouseholdMembersAction,
  createHouseholdAction,
  removeHouseholdMemberAction,
  setHouseholdRoleAction,
  updateHouseholdAction,
} from "@/app/w/[org]/(shell)/people/household-actions";
import { PersonPicker } from "@/components/app/person-picker";
import { Button } from "@/components/ui/button";
import { Field, FormMessage, Input, Select, SubmitButton } from "@/components/ui/form";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/overlay";
import { Avatar, Card, CardHeader } from "@/components/ui/primitives";
import { toast, withToast } from "@/components/ui/toast";
import { HOUSEHOLD_ROLES, label } from "@/lib/constants";

type Member = { personId: string; name: string; role: string; age: number | null };
type Household = { id: string; name: string; address: string | null; primaryContactId: string | null; members: Member[] };

const ROLE_LABEL: Record<string, string> = { head: "Head", spouse: "Spouse", child: "Child", other: "Other" };

function RoleSelect({ name = "role", defaultValue = "other", ...props }: ComponentProps<"select">) {
  return (
    <Select {...props} name={name} defaultValue={defaultValue}>
      {HOUSEHOLD_ROLES.map((r) => (
        <option key={r} value={r}>
          {label(r)}
        </option>
      ))}
    </Select>
  );
}

function CreateForm({ slug, personId, suggestedName }: { slug: string; personId: string; suggestedName: string }) {
  const [state, action] = useActionState(withToast(createHouseholdAction.bind(null, slug, personId)), undefined);
  if (state?.ok) return <FormMessage state={state} />;
  return (
    <form action={action} className="flex flex-col gap-4">
      <FormMessage state={state} />
      <Field label="Household name" error={state?.fieldErrors?.name}>
        {(p) => <Input {...p} name="name" defaultValue={suggestedName} required />}
      </Field>
      <Field label="Address" optional hint="Defaults to this person's address.">
        {(p) => <Input {...p} name="address" autoComplete="street-address" />}
      </Field>
      <Field label="Their role in the household">{(p) => <RoleSelect {...p} defaultValue="head" />}</Field>
      <SubmitButton>Create household</SubmitButton>
    </form>
  );
}

function AddForm({ slug, personId, householdId }: { slug: string; personId: string; householdId: string }) {
  const [state, action] = useActionState(withToast(addHouseholdMembersAction.bind(null, slug, personId, householdId)), undefined);
  if (state?.ok) return <FormMessage state={state} />;
  return (
    <form action={action} className="flex flex-col gap-4">
      <FormMessage state={state} />
      <PersonPicker slug={slug} name="personId" multiple label="Who lives here?" />
      <Field label="Role">{(p) => <RoleSelect {...p} defaultValue="child" />}</Field>
      <SubmitButton>Add to household</SubmitButton>
    </form>
  );
}

function EditForm({ slug, personId, household }: { slug: string; personId: string; household: Household }) {
  const [state, action] = useActionState(withToast(updateHouseholdAction.bind(null, slug, personId, household.id)), undefined);
  if (state?.ok) return <FormMessage state={state} />;
  return (
    <form action={action} className="flex flex-col gap-4">
      <FormMessage state={state} />
      <Field label="Household name" error={state?.fieldErrors?.name}>
        {(p) => <Input {...p} name="name" defaultValue={household.name} required />}
      </Field>
      <Field label="Address" optional>
        {(p) => <Input {...p} name="address" defaultValue={household.address ?? ""} />}
      </Field>
      <Field label="Primary contact">
        {(p) => (
          <Select {...p} name="primaryContactId" defaultValue={household.primaryContactId ?? ""}>
            <option value="">—</option>
            {household.members.map((m) => (
              <option key={m.personId} value={m.personId}>
                {m.name}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <SubmitButton>Save household</SubmitButton>
    </form>
  );
}

function MemberRow({ slug, personId, household, m, canEdit }: { slug: string; personId: string; household: Household; m: Member; canEdit: boolean }) {
  const [pending, start] = useTransition();
  const [confirm, setConfirm] = useState(false);
  const self = m.personId === personId;
  return (
    <li className="flex items-center gap-3 py-2">
      <Avatar name={m.name} size="sm" />
      <div className="min-w-0 flex-1">
        {self ? (
          <p className="truncate text-sm font-medium">{m.name}</p>
        ) : (
          <Link href={`/w/${slug}/people/${m.personId}`} className="block truncate text-sm font-medium hover:underline">
            {m.name}
          </Link>
        )}
        <p className="text-xs text-sand-500">
          {ROLE_LABEL[m.role] ?? m.role}
          {m.age !== null && ` · ${m.age}`}
          {household.primaryContactId === m.personId && " · Primary contact"}
        </p>
      </div>
      {canEdit &&
        (confirm ? (
          <span className="flex items-center gap-1">
            <Button
              size="sm"
              variant="danger"
              disabled={pending}
              onClick={() =>
                start(async () => {
                  const r = await removeHouseholdMemberAction(slug, personId, household.id, m.personId);
                  if (r?.error) toast(r.error, "error");
                  setConfirm(false);
                })
              }
            >
              Remove
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setConfirm(false)}>
              Cancel
            </Button>
          </span>
        ) : (
          <>
            <select
              aria-label={`${m.name}'s role`}
              defaultValue={m.role}
              disabled={pending}
              onChange={(e) => start(async () => void (await setHouseholdRoleAction(slug, personId, household.id, m.personId, e.target.value)))}
              className="h-8 rounded-md border border-sand-200 bg-surface px-2 text-xs text-sand-700"
            >
              {HOUSEHOLD_ROLES.map((r) => (
                <option key={r} value={r}>
                  {ROLE_LABEL[r]}
                </option>
              ))}
            </select>
            <Button size="icon-sm" variant="ghost" aria-label={`Remove ${m.name} from household`} onClick={() => setConfirm(true)}>
              <UserMinus />
            </Button>
          </>
        ))}
    </li>
  );
}

export function HouseholdCard({
  slug,
  personId,
  household,
  canEdit,
  suggestedName,
}: {
  slug: string;
  personId: string;
  household: Household | null;
  canEdit: boolean;
  suggestedName: string;
}) {
  if (!household) {
    return (
      <Card>
        <CardHeader
          title="Household"
          action={
            canEdit ? (
              <Dialog>
                <DialogTrigger asChild>
                  <Button size="sm" variant="secondary">
                    <Plus /> Create household
                  </Button>
                </DialogTrigger>
                <DialogContent title="Create a household" description="Link family members who live together." size="sm">
                  <CreateForm slug={slug} personId={personId} suggestedName={suggestedName} />
                </DialogContent>
              </Dialog>
            ) : null
          }
        />
        <p className="flex items-center gap-2 px-5 pb-5 text-sm text-sand-500">
          <House className="size-4 text-sand-400" /> Not linked to a household yet.
        </p>
      </Card>
    );
  }
  return (
    <Card>
      <CardHeader
        title={household.name}
        description={
          household.address ? (
            <span className="flex items-center gap-1">
              <MapPin className="size-3.5" /> {household.address}
            </span>
          ) : (
            "Household"
          )
        }
        action={
          canEdit ? (
            <div className="flex gap-1">
              <Dialog>
                <DialogTrigger asChild>
                  <Button size="icon-sm" variant="ghost" aria-label="Edit household">
                    <Pencil />
                  </Button>
                </DialogTrigger>
                <DialogContent title="Edit household" size="sm">
                  <EditForm slug={slug} personId={personId} household={household} />
                </DialogContent>
              </Dialog>
              <Dialog>
                <DialogTrigger asChild>
                  <Button size="icon-sm" variant="ghost" aria-label="Add household member">
                    <UserPlus />
                  </Button>
                </DialogTrigger>
                <DialogContent title={`Add to ${household.name}`} size="sm">
                  <AddForm slug={slug} personId={personId} householdId={household.id} />
                </DialogContent>
              </Dialog>
            </div>
          ) : null
        }
      />
      <ul className="divide-y divide-sand-100 px-5 pb-3">
        {household.members.map((m) => (
          <MemberRow key={m.personId} slug={slug} personId={personId} household={household} m={m} canEdit={canEdit} />
        ))}
      </ul>
    </Card>
  );
}
