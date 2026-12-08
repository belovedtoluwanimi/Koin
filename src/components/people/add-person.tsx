"use client";
import { UserPlus } from "lucide-react";
import { createPersonAction } from "@/app/w/[org]/(shell)/people/actions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/overlay";
import { PersonForm, type FormCustomField } from "./person-form";

export function AddPersonButton({
  slug,
  team,
  ministries,
  customFields,
  autoNumber,
}: {
  slug: string;
  team: { id: string; name: string }[];
  ministries: string[];
  customFields?: FormCustomField[];
  autoNumber?: boolean;
}) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button>
          <UserPlus /> Add person
        </Button>
      </DialogTrigger>
      <DialogContent title="Add a person" description="Add someone to your church directory." size="lg">
        <PersonForm action={createPersonAction.bind(null, slug)} team={team} ministries={ministries} customFields={customFields} autoNumber={autoNumber} submitLabel="Add person" />
      </DialogContent>
    </Dialog>
  );
}
