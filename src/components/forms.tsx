"use client";

import { useActionState, useState } from "react";
import { useFormStatus } from "react-dom";
import type { ActionState } from "@/lib/action";

type Action = (prev: ActionState, form: FormData) => Promise<ActionState>;

/** A form wired to a server action that shows the action's error or success message. */
export function ActionForm({
  action, children, className, quiet,
}: { action: Action; children: React.ReactNode; className?: string; quiet?: boolean }) {
  const [state, formAction] = useActionState(action, null);
  return (
    <form action={formAction} className={className}>
      {children}
      {state?.error && (
        <p role="alert" className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-rink">{state.error}</p>
      )}
      {state?.message && !quiet && (
        <p role="status" className="mt-2 rounded-lg bg-green-50 px-3 py-2 text-sm whitespace-pre-line text-green-800">
          {state.message}
        </p>
      )}
    </form>
  );
}

export function Submit({
  children, className = "btn-primary", pendingText = "Saving…",
}: { children: React.ReactNode; className?: string; pendingText?: string }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className={className}>
      {pending ? pendingText : children}
    </button>
  );
}

export function CopyButton({ value, label = "Copy link" }: { value: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className="btn-ghost px-2 py-1 text-xs"
      onClick={async () => {
        await navigator.clipboard.writeText(value);
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      }}
    >
      {copied ? "Copied" : label}
    </button>
  );
}
