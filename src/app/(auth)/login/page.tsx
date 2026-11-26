import Link from "next/link";
import { signIn } from "@/app/actions/auth";
import { ActionForm, Submit } from "@/components/forms";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  const suffix = next ? `?next=${encodeURIComponent(next)}` : "";
  return (
    <>
      <h1 className="h1 mb-4">Sign in</h1>
      <ActionForm action={signIn} className="space-y-4">
        <input type="hidden" name="next" value={next ?? ""} />
        <div>
          <label className="label" htmlFor="email">Email</label>
          <input className="input" id="email" name="email" type="email" autoComplete="email" required />
        </div>
        <div>
          <label className="label" htmlFor="password">Password</label>
          <input className="input" id="password" name="password" type="password" autoComplete="current-password" required />
        </div>
        <Submit className="btn-primary w-full" pendingText="Signing in…">Sign in</Submit>
      </ActionForm>
      <p className="sub mt-4 text-center">
        New here? <Link className="text-brand hover:underline" href={`/signup${suffix}`}>Create an account</Link>
      </p>
    </>
  );
}
