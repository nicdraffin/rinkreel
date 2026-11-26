import Link from "next/link";
import { redirect } from "next/navigation";
import { Logo, Notice } from "@/components/ui";
import { env } from "@/lib/env";
import { getUser } from "@/lib/auth";

const FEATURES = [
  ["Standard skill tests", "Four drills every player does the same way, filmed on any phone. No installed cameras."],
  ["Evaluations without spreadsheets", "Drill results and evaluator scores in one ranked table, by bib number, ready to export."],
  ["A record that follows the player", "Progress over seasons and an anonymous age-group comparison, owned by the family."],
  ["Parents stay in control", "Nothing is shown until a parent consents. Every clip is approved by a parent first."],
];

export default async function Home() {
  if (env.supabaseConfigured && (await getUser())) redirect("/dashboard");
  return (
    <main>
      <header className="bg-navy text-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-4">
          <Logo />
          <div className="flex gap-2">
            <Link href="/login" className="btn-ghost">Sign in</Link>
            <Link href="/signup" className="btn-primary">Create account</Link>
          </div>
        </div>
        <div className="mx-auto max-w-5xl px-4 pt-14 pb-20">
          <h1 className="max-w-2xl text-4xl font-extrabold tracking-tight sm:text-5xl">
            Player development for minor hockey, from any phone.
          </h1>
          <p className="mt-4 max-w-xl text-lg text-slate-300">
            Run skill tests and evaluations, track every player&apos;s progress, and give families
            feedback their coach has approved.
          </p>
        </div>
      </header>
      <div className="mx-auto max-w-5xl px-4 py-10">
        {!env.supabaseConfigured && (
          <div className="mb-6">
            <Notice tone="amber">
              Setup needed: add your Supabase keys to <code>.env.local</code> (see README.md), then restart.
            </Notice>
          </div>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          {FEATURES.map(([title, text]) => (
            <div key={title} className="card">
              <h2 className="font-semibold">{title}</h2>
              <p className="sub mt-1">{text}</p>
            </div>
          ))}
        </div>
      </div>
    </main>
  );
}
