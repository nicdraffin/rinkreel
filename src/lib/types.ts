export type Drill = {
  id: string; key: string; name: string; unit: string;
  lower_is_better: boolean; instructions: string[]; sort: number;
};
export type Player = {
  id: string; association_id: string; first_name: string; last_name: string;
  birth_year: number; position: string | null; shoots: string | null;
  profile_consent_at: string | null; ai_training_opt_in: boolean;
};
export type Clip = {
  id: string; player_id: string; uploaded_by: string | null; source: string; kind: string;
  drill_id: string | null; session_id: string | null; title: string; status: string;
  mux_upload_id: string | null; mux_asset_id: string | null; mux_playback_id: string | null;
  duration_seconds: number | null; approval_status: string; created_at: string;
};
export type Feedback = {
  id: string; player_id: string; clip_id: string | null; session_id: string | null;
  author_type: "coach" | "system" | "ai"; author_id: string | null;
  status: "draft" | "approved" | "rejected"; points: string[];
  reviewed_by: string | null; reviewed_at: string | null; created_at: string;
};
export type Percentile = {
  drill_id: string; latest: number; previous: number | null;
  percentile: number | null; cohort_size: number;
};

/** Supabase returns to-one joins as a single object; the untyped client types them loosely. */
export const one = <T,>(v: unknown) => (Array.isArray(v) ? v[0] : v) as T | null;
