"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import MuxPlayer from "@mux/mux-player-react";
import MuxUploader from "@mux/mux-uploader-react";
import { refreshClip, startUpload } from "@/app/actions/clips";

export function ClipPlayer({
  playbackId, tokens, title,
}: { playbackId: string; tokens: { playback: string; thumbnail: string }; title: string }) {
  return (
    <MuxPlayer
      playbackId={playbackId}
      tokens={tokens}
      metadata={{ video_title: title }}
      accentColor="#1d6fe0"
      style={{ aspectRatio: "16 / 9", width: "100%", borderRadius: 12, overflow: "hidden" }}
    />
  );
}

/** Uploads straight from the browser to Mux. Uploads are chunked and resume after a dropped connection. */
export function ClipUploader({ clipId }: { clipId: string }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  return (
    <div>
      <MuxUploader
        endpoint={() => startUpload(clipId)}
        onSuccess={async () => {
          await refreshClip(clipId);
          router.refresh();
        }}
        onUploadError={() => setError("The upload failed. Check your connection and try again.")}
      />
      {error && <p role="alert" className="mt-2 text-sm text-rink">{error}</p>}
      <p className="sub mt-2">Keep this page open until the upload finishes. On arena wifi it can take a few minutes.</p>
    </div>
  );
}

/** While Mux is processing a clip, checks every few seconds and refreshes the page when it's ready. */
export function ClipStatusPoller({ clipId }: { clipId: string }) {
  const router = useRouter();
  useEffect(() => {
    const timer = setInterval(async () => {
      try {
        const status = await refreshClip(clipId);
        if (status === "ready" || status === "errored") router.refresh();
      } catch {
        // Try again on the next tick.
      }
    }, 5000);
    return () => clearInterval(timer);
  }, [clipId, router]);
  return <p className="sub">Processing the video. This page updates by itself when it&apos;s ready.</p>;
}
