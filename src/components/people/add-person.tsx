"use client";
import { UserPlus } from "lucide-react";
import { createPersonAction } from "@/app/w/[org]/(shell)/people/actions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/overlay";
import { PersonForm } from "./person-form";

export function AddPersonButton({ slug, team, ministries }: { slug: string; team: { id: string; name: string }[]; ministries: string[] }) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button>
          <UserPlus /> Add person
        </Button>
      </DialogTrigger>
      <DialogContent title="Add a person" description="Add someone to your church directory." size="lg">
        <PersonForm action={createPersonAction.bind(null, slug)} team={team} ministries={ministries} submitLabel="Add person" />
      </DialogContent>
    </Dialog>
  );
}
