import Link from "next/link";
import { signUp } from "@/app/actions/auth";
import { ActionForm, Submit } from "@/components/forms";

export default async function SignupPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  const suffix = next ? `?next=${encodeURIComponent(next)}` : "";
  return (
    <>
      <h1 className="h1">Create your account</h1>
      <p className="sub mt-1 mb-4">
        For parents, coaches and association staff. Players under 18 don&apos;t sign up; a parent or
        guardian manages their profile.
      </p>
      <ActionForm action={signUp} className="space-y-4">
        <input type="hidden" name="next" value={next ?? ""} />
        <div>
          <label className="label" htmlFor="full_name">Your full name</label>
          <input className="input" id="full_name" name="full_name" autoComplete="name" required />
        </div>
        <div>
          <label className="label" htmlFor="email">Email</label>
          <input className="input" id="email" name="email" type="email" autoComplete="email" required />
        </div>
        <div>
          <label className="label" htmlFor="password">Password</label>
          <input className="input" id="password" name="password" type="password" autoComplete="new-password" minLength={8} required />
        </div>
        <Submit className="btn-primary w-full" pendingText="Creating…">Create account</Submit>
      </ActionForm>
      <p className="sub mt-4 text-center">
        Already have an account? <Link className="text-brand hover:underline" href={`/login${suffix}`}>Sign in</Link>
      </p>
    </>
  );
}
