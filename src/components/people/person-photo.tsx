"use client";
import { Camera, ImageUp, Trash2 } from "lucide-react";
import { useState, useTransition } from "react";
import { personPhotoAction } from "@/app/w/[org]/(shell)/people/actions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/overlay";
import { Avatar } from "@/components/ui/primitives";
import { toast } from "@/components/ui/toast";
import { compressImage } from "@/lib/compress-image";

/** The profile picture, with a button to add, change or remove the photo. */
export function PersonPhoto({ slug, personId, name, src }: { slug: string; personId: string; name: string; src: string | null }) {
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [preparing, setPreparing] = useState(false);
  const [pending, start] = useTransition();
  const [removing, startRemove] = useTransition();

  const reset = () => {
    setFile(null);
    setPreview(null);
    setError(null);
  };
  const send = (remove: boolean) => {
    const fd = new FormData();
    if (remove) fd.set("remove", "1");
    else if (file) fd.set("photo", file);
    (remove ? startRemove : start)(async () => {
      const r = await personPhotoAction(slug, personId, undefined, fd);
      if (r?.error) return setError(r.error);
      toast(r?.message ?? "Saved.");
      reset();
      setOpen(false);
    });
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) reset();
      }}
    >
      <DialogTrigger asChild>
        <button type="button" className="group relative shrink-0 rounded-full focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:outline-none" aria-label={src ? "Change photo" : "Add photo"}>
          <Avatar name={name} src={src} size="xl" className="max-sm:size-16 max-sm:text-xl" />
          <span className="absolute -right-0.5 -bottom-0.5 grid size-7 place-items-center rounded-full border-2 border-surface bg-ink text-white shadow transition-transform group-hover:scale-110">
            <Camera className="size-3.5" />
          </span>
        </button>
      </DialogTrigger>
      <DialogContent title={src ? "Change photo" : "Add a photo"} size="sm">
        <div className="flex flex-col items-center gap-4">
          <Avatar name={name} src={preview ?? src} size="xl" className="size-28 text-3xl" />
          <label className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-md border border-sand-200 bg-surface px-4 text-sm font-medium shadow-card hover:bg-sand-100 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-emerald-500">
            <ImageUp className="size-4" /> {preparing ? "Preparing…" : "Choose a photo"}
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="sr-only"
              aria-label="Photo"
              onChange={async (e) => {
                const f = e.currentTarget.files?.[0];
                e.currentTarget.value = "";
                setError(null);
                if (!f) return;
                setPreparing(true);
                try {
                  // Phone photos are several MB: shrink them here so the upload is small and quick.
                  const small = await compressImage(f, { box: 640, name: "photo" });
                  setFile(small);
                  setPreview(URL.createObjectURL(small));
                } catch {
                  setError("We couldn't read that image. Try a PNG or JPEG photo.");
                } finally {
                  setPreparing(false);
                }
              }}
            />
          </label>
          <p className="text-center text-[12px] text-sand-500">Only your church team can see photos. A clear face, square-ish, works best.</p>
          {error && (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          )}
          <div className="flex w-full justify-between gap-2">
            {src ? (
              <Button variant="ghost" loading={removing} disabled={pending} onClick={() => send(true)}>
                <Trash2 /> Remove
              </Button>
            ) : (
              <span />
            )}
            <Button loading={pending} disabled={!file || preparing || removing} onClick={() => send(false)}>
              Save photo
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
