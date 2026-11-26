import { unstable_rethrow } from "next/navigation";
import type { z } from "zod";

export type ActionState = { error?: string; message?: string } | null;

/** An error whose message is safe to show to the user. */
export class AppError extends Error {}

/** Wraps a server action body so user-facing errors come back as form state. */
export async function run(fn: () => Promise<ActionState | void>): Promise<ActionState> {
  try {
    return (await fn()) ?? { message: "Saved" };
  } catch (e) {
    unstable_rethrow(e); // lets redirect() and notFound() through
    if (e instanceof AppError) return { error: e.message };
    console.error(e);
    return { error: "Something went wrong. Please try again." };
  }
}

/** Validates form fields with a zod schema; the first problem becomes the error shown. */
export function parse<T extends z.ZodType>(schema: T, form: FormData): z.infer<T> {
  const result = schema.safeParse(Object.fromEntries(form));
  if (!result.success) {
    const issue = result.error.issues[0];
    throw new AppError(issue.path.length ? `${issue.path.join(".")}: ${issue.message}` : issue.message);
  }
  return result.data;
}

/** Unwraps a Supabase result, throwing on a database error. */
export function ok<T>(res: { data: T; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message);
  return res.data;
}

/** Like ok(), for queries that must return a row (insert ... select().single()). */
export function row<T>(res: { data: T; error: { message: string } | null }): NonNullable<T> {
  const data = ok(res);
  if (data == null) throw new Error("Expected a row but got none.");
  return data;
}
