"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { AppError, ok, parse, run, type ActionState } from "@/lib/action";
import { requireUser } from "@/lib/auth";
import { env } from "@/lib/env";

/** Only allow redirects back into this site. */
const safeNext = (next: string | undefined) =>
  next && /^\/(?![\/\\])/.test(next) ? next : "/dashboard";

export async function signIn(_: ActionState, form: FormData): Promise<ActionState> {
  return run(async () => {
    const { email, password, next } = parse(
      z.object({ email: z.email(), password: z.string().min(1), next: z.string().optional() }),
      form,
    );
    const supabase = await createClient();
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw new AppError("That email and password don't match.");
    redirect(safeNext(next));
  });
}

export async function signUp(_: ActionState, form: FormData): Promise<ActionState> {
  return run(async () => {
    const { full_name, email, password, next } = parse(
      z.object({
        full_name: z.string().trim().min(2, "Enter your full name"),
        email: z.email(),
        password: z.string().min(8, "Use at least 8 characters"),
        next: z.string().optional(),
      }),
      form,
    );
    const supabase = await createClient();
    const dest = safeNext(next);
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: { full_name },
        emailRedirectTo: `${env.siteUrl()}/auth/confirm?next=${encodeURIComponent(dest)}`,
      },
    });
    if (error) throw new AppError(error.message);
    if (data.session) redirect(dest);
    return { message: "Check your email for a link to confirm your account." };
  });
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/");
}

export async function acceptInvite(_: ActionState, form: FormData): Promise<ActionState> {
  return run(async () => {
    const user = await requireUser();
    const { token } = parse(z.object({ token: z.string().min(10) }), form);
    const db = createAdminClient();
    const invite = ok(await db.from("invites").select("*").eq("token", token).maybeSingle());
    if (!invite) throw new AppError("This invite link isn't valid.");
    if (invite.accepted_at) throw new AppError("This invite has already been used.");
    if (new Date(invite.expires_at) < new Date())
      throw new AppError("This invite has expired. Ask for a new one.");
    if (invite.email && invite.email.toLowerCase() !== user.email?.toLowerCase())
      throw new AppError(`This invite was sent to ${invite.email}. Sign in with that email to accept it.`);

    // Claim the invite first, so two people can't both use the same link.
    const claimed = ok(
      await db.from("invites")
        .update({ accepted_at: new Date().toISOString(), accepted_by: user.id })
        .eq("id", invite.id).is("accepted_at", null).select("id"),
    );
    if (!claimed?.length) throw new AppError("This invite has already been used.");

    if (invite.role === "association_admin") {
      ok(await db.from("association_admins").upsert({ association_id: invite.association_id, user_id: user.id }));
      redirect(`/associations/${invite.association_id}`);
    }
    if (invite.role === "coach") {
      ok(await db.from("team_coaches").upsert({ team_id: invite.team_id, user_id: user.id }));
      redirect(`/teams/${invite.team_id}`);
    }
    ok(await db.from("guardians").upsert({ player_id: invite.player_id, user_id: user.id }));
    redirect(`/players/${invite.player_id}/consent`);
  });
}
