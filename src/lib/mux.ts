import Mux from "@mux/mux-node";
import { env } from "@/lib/env";
import { AppError } from "@/lib/action";

// All video is stored with a SIGNED playback policy: a clip can only be played
// with a short-lived token that this server issues after a permission check.
// There are no public video URLs.

let client: Mux | null = null;

export function mux() {
  if (!env.muxConfigured) throw new AppError("Video isn't set up yet. Add the Mux keys to .env.local.");
  client ??= new Mux({
    tokenId: process.env.MUX_TOKEN_ID,
    tokenSecret: process.env.MUX_TOKEN_SECRET,
    jwtSigningKey: process.env.MUX_SIGNING_KEY,
    jwtPrivateKey: process.env.MUX_PRIVATE_KEY,
    webhookSecret: process.env.MUX_WEBHOOK_SECRET,
  });
  return client;
}

/** A one-time URL the browser uploads the file to directly (resumable). */
export async function createDirectUpload(clipId: string) {
  const upload = await mux().video.uploads.create({
    cors_origin: env.siteUrl(),
    new_asset_settings: { playback_policies: ["signed"], passthrough: clipId },
  });
  if (!upload.url) throw new Error("Mux did not return an upload URL.");
  return { id: upload.id, url: upload.url };
}

export async function playbackTokens(playbackId: string, expiration = "4h") {
  const [playback, thumbnail] = await Promise.all([
    mux().jwt.signPlaybackId(playbackId, { type: "video", expiration }),
    mux().jwt.signPlaybackId(playbackId, { type: "thumbnail", expiration }),
  ]);
  return { playback, thumbnail };
}

export type ClipVideoState = {
  status: "waiting_upload" | "processing" | "ready" | "errored";
  mux_asset_id?: string;
  mux_playback_id?: string;
  duration_seconds?: number;
};

/**
 * Asks Mux where an upload has got to. Used as a fallback to the webhook,
 * which can't reach a laptop during local development.
 */
export async function fetchUploadState(uploadId: string): Promise<ClipVideoState> {
  const upload = await mux().video.uploads.retrieve(uploadId);
  if (upload.status === "errored" || upload.status === "cancelled" || upload.status === "timed_out")
    return { status: "errored" };
  if (!upload.asset_id) return { status: "waiting_upload" };
  const asset = await mux().video.assets.retrieve(upload.asset_id);
  if (asset.status === "errored") return { status: "errored", mux_asset_id: asset.id };
  if (asset.status !== "ready") return { status: "processing", mux_asset_id: asset.id };
  return {
    status: "ready",
    mux_asset_id: asset.id,
    mux_playback_id: asset.playback_ids?.[0]?.id,
    duration_seconds: asset.duration,
  };
}
