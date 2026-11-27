"use client";

import { useFormStatus } from "react-dom";
import { buttonClass } from "./ui/button";

export function SubmitButton({
  children,
  variant = "default",
  className,
}: {
  children: React.ReactNode;
  variant?: "default" | "outline" | "ghost" | "destructive" | "secondary";
  className?: string;
}) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className={buttonClass(variant, "default", className)}>
      {pending ? "Working…" : children}
    </button>
  );
}
