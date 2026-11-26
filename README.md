# RinkReel MVP

Skill tests, evaluations and player development for minor hockey associations.
This is the first real build, following the MVP plan: start with one
association, standard drills filmed on any phone, results entered by hand, and
coach-approved feedback. AI comes later, on top of the data this collects.

**Stack:** Next.js 16 (App Router, TypeScript, Tailwind) · Supabase (Postgres,
auth, row-level security) · Mux (video upload, storage, playback).

## What works today

| Who | What they can do |
| --- | --- |
| Association admin | Register the association, create teams, invite coaches and other admins, run evaluations with bib numbers and a weighted ranking, export results as CSV, see consent rates |
| Coach | Manage a roster (add players or paste a CSV), create invite links for parents, run skill-test sessions, enter results, tag clips, write feedback, approve or edit drafted feedback |
| Parent / guardian | Accept an invite, give consent, see their child's results over time with an anonymous age-group comparison, approve every clip, upload clips, create private share links that expire, download their child's data, withdraw consent |
| Anyone with a share link | See one player's results (and clips or feedback if the parent included them) without an account |

Players under 18 never have a login.

## Getting it running

You need Node 20.9 or newer, a Supabase project, and (for video) a Mux account.

1. **Install**
   ```bash
   npm install
   cp .env.example .env.local
   ```
2. **Supabase.** Create a project at supabase.com. In *Project Settings > API*
   copy the project URL, the publishable (anon) key and the secret
   (service_role) key into `.env.local`.
3. **Database.** Open the Supabase SQL editor and run the three files in
   `supabase/migrations/` in order (`0001`, `0002`, `0003`). Or, with the
   Supabase CLI: `supabase link --project-ref <ref>` then `supabase db push`.
4. **Auth settings.** In *Authentication > URL Configuration*, set the Site URL
   to `http://localhost:3000` and add `http://localhost:3000/auth/confirm` to
   the redirect URLs. For local testing it's easiest to turn off *Confirm
   email* under *Authentication > Sign In / Providers > Email*; turn it back on
   before real users sign up.
5. **Demo data (optional).** `npm run seed:demo` creates a demo association
   with 14 made-up players, two skill-test sessions and an evaluation, and
   prints three logins (admin, coach, parent). Never run it against a project
   holding real data.
6. **Run it.** `npm run dev`, then open http://localhost:3000.

### Video (Mux)

Everything except clips works without Mux. To turn clips on:

1. *Settings > Access Tokens*: create a token with Mux Video read and write.
   Put the ID and secret in `MUX_TOKEN_ID` and `MUX_TOKEN_SECRET`.
2. *Settings > Signing Keys*: create a key. Put the key ID in `MUX_SIGNING_KEY`
   and the base64 private key in `MUX_PRIVATE_KEY`.
3. For a deployed site, add a webhook pointing at
   `https://<your-site>/api/mux/webhook` and put its signing secret in
   `MUX_WEBHOOK_SECRET`. On localhost Mux can't reach the webhook, so the clip
   page polls Mux instead; no tunnel is needed.
4. `NEXT_PUBLIC_SITE_URL` must match the address in the browser exactly, or
   uploads are blocked by CORS.

## Checks

```bash
npm run typecheck   # TypeScript
npm run lint        # ESLint
npm test            # unit tests: ranking, CSV import, feedback drafts
npm run test:db     # runs the migrations in an in-process Postgres and
                    # checks the access rules as admin / coach / parent / outsider
npm run build       # production build
```

`npm run test:db` is the one to run after any change to
`supabase/migrations/`. It proves, for example, that a parent can't read
another child's results and that a coach can't see a clip until a parent
approves it.

## How it's put together

```
supabase/migrations/   schema, row-level security, the 4 drills and coaching tags
scripts/               database access tests, demo seed
src/proxy.ts           refreshes the session, sends signed-out visitors to /login
src/lib/               auth checks, scoring, CSV, Mux, consent wording
src/app/actions/       every write in the app (server actions)
src/app/(app)/         signed-in pages: dashboard, association, team, session, player, clip, review
src/app/s/[token]/     public share-link page
src/app/api/mux/       Mux webhook
```

### Security model

- **Reads** go through Supabase as the signed-in user, so Postgres row-level
  security decides what each person can see. The rules live in
  `0002_security.sql`.
- **Writes** never come from the browser. Each server action checks permission
  (`src/lib/auth.ts`) and then writes with the service-role key. There are no
  insert, update or delete policies, so a stolen browser session can't write
  directly.
- **Video** uses Mux signed playback. There are no public video URLs; the
  server issues a short-lived token after checking access.
- **Share links** store only a hash of the token, expire, can be revoked, and
  count views.
- **Age-group comparisons** come from one database function that returns only
  the player's own numbers and a percentile, and returns no percentile for
  groups under 5.

### Built ready for AI

- `clips` records where each video came from (`phone`, `livebarn`, `hudl`), what
  it is (`drill`, `game`, `highlight`) and which drill it shows.
- `clip_labels` holds a coach's tags with timestamps from a fixed list of tags.
  These are the labelled examples a video model will need.
- `feedback` has an author type (`coach`, `system`, `ai`) and a status. Today
  "Draft feedback from results" writes rule-based drafts as `system`.
  `src/lib/feedback-draft.ts` is the place to swap in a language model; its
  drafts would be stored as `ai` and reviewed in the same queue.
- `feedback.original_points` keeps the draft as written, so a coach's edits can
  be compared with it later.
- `players.ai_training_opt_in` is a separate, optional consent. Only clips of
  opted-in players may be used for training.

## Not done yet (in rough priority order)

1. **Legal review.** The consent wording in `src/lib/consent.ts` is a
   placeholder. Get advice on PIPEDA and Alberta's PIPA before any real
   child's data goes in. Decide with the lawyer whether an association may
   record results before a parent consents (the app currently allows that, but
   blocks clips and hides everything from the family until consent).
2. **Invite emails.** Invites are links that staff copy and send themselves.
   Add an email service so they go out automatically. Until then, always enter
   the parent's email when inviting: an invite with an email can only be
   accepted by that address, while one without can be used by whoever has the
   link.
3. **Who can register an association.** Anyone with an account can create one.
   They only ever see their own data, but before launch this should need
   approval.
4. **Permanent deletion.** Parents can withdraw consent and delete individual
   clips. Deleting a whole player record is an admin job done in Supabase for
   now.
5. **Blurring other players in game footage.** Not built. Game clips show
   everyone on the ice, and the upload page says so.
6. **Scouts, messaging, the public feed, mobile apps.** Later phases.
7. **Typed database client.** Run `supabase gen types typescript` and pass the
   types to the Supabase clients to catch column typos at compile time.
8. **End-to-end tests** against a real Supabase project (see below).

## What has and hasn't been tested

Tested: type-check, lint, production build, unit tests, the database access
rules (in an in-process Postgres with a stand-in for Supabase's auth schema),
and that the built app serves the public pages and redirects signed-out
visitors.

Not yet tested: the signed-in pages and server actions against a live Supabase
project, and video upload and playback against a live Mux account. Both need
your accounts. Expect to find and fix a few issues the first time you click
through with the demo data.
