"use client";

import { useRef } from "react";
import { buttonClass } from "./button";

type Field = { name: string; value: string };

export function ConfirmDialog({
  trigger,
  title,
  description,
  action,
  csrf,
  fields,
  confirmLabel,
  variant = "destructive",
}: {
  trigger: string;
  title: string;
  description: string;
  action: string;
  csrf: string;
  fields: Field[];
  confirmLabel: string;
  variant?: "default" | "destructive" | "outline";
}) {
  const ref = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button type="button" className={buttonClass(variant, "sm")} onClick={() => ref.current?.showModal()}>
        {trigger}
      </button>
      <dialog
        ref={ref}
        className="w-[min(92vw,440px)] rounded-2xl border border-[var(--border)] bg-[var(--card)] p-0 text-[var(--foreground)] shadow-2xl backdrop:bg-slate-950/40"
      >
        <form method="post" action={action} className="p-5">
          <input type="hidden" name="csrf" value={csrf} />
          {fields.map((field) => (
            <input key={field.name} type="hidden" name={field.name} value={field.value} />
          ))}
          <h2 className="text-base font-semibold">{title}</h2>
          <p className="mt-2 text-sm text-[var(--muted-foreground)]">{description}</p>
          <div className="mt-5 flex justify-end gap-2">
            <button type="button" className={buttonClass("outline", "sm")} onClick={() => ref.current?.close()}>
              Cancel
            </button>
            <button type="submit" className={buttonClass(variant, "sm")}>
              {confirmLabel}
            </button>
          </div>
        </form>
      </dialog>
    </>
  );
}
