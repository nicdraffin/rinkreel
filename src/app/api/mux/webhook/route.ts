import { mux } from "@/lib/mux";
import { createAdminClient } from "@/lib/supabase/admin";

// Mux calls this as a video moves from uploaded -> processing -> ready.
// Set the URL in the Mux dashboard to https://<your-site>/api/mux/webhook
// and put the signing secret in MUX_WEBHOOK_SECRET.
export async function POST(request: Request) {
  const body = await request.text();
  let event;
  try {
    // Verifies the signature; throws if the request didn't come from Mux.
    event = await mux().webhooks.unwrap(body, request.headers);
  } catch {
    return new Response("Invalid signature", { status: 400 });
  }

  const db = createAdminClient();
  switch (event.type) {
    case "video.upload.asset_created":
      await db.from("clips")
        .update({ status: "processing", mux_asset_id: event.data.asset_id })
        .eq("mux_upload_id", event.data.id);
      break;
    case "video.asset.ready": {
      const update = {
        status: "ready",
        mux_asset_id: event.data.id,
        mux_playback_id: event.data.playback_ids?.[0]?.id ?? null,
        duration_seconds: event.data.duration ?? null,
      };
      // passthrough carries our clip id; fall back to the upload id.
      if (event.data.passthrough) await db.from("clips").update(update).eq("id", event.data.passthrough);
      else if (event.data.upload_id) await db.from("clips").update(update).eq("mux_upload_id", event.data.upload_id);
      break;
    }
    case "video.asset.errored":
      if (event.data.passthrough) await db.from("clips").update({ status: "errored" }).eq("id", event.data.passthrough);
      break;
    case "video.upload.errored":
    case "video.upload.cancelled":
      await db.from("clips").update({ status: "errored" }).eq("mux_upload_id", event.data.id);
      break;
  }
  return new Response("ok");
}
