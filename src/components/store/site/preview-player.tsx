"use client";

import MuxPlayer from "@mux/mux-player-react";

/** Free preview lesson on a course's sales page (signed token issued on the server). */
export function PreviewPlayer({ playbackId, token, title }: { playbackId: string; token: string | null; title: string }) {
  return (
    <div className="cs-preview">
      <MuxPlayer
        playbackId={playbackId}
        tokens={token ? { playback: token } : undefined}
        metadata={{ video_title: title }}
        streamType="on-demand"
        accentColor="var(--accent)"
        style={{ aspectRatio: "16 / 9", width: "100%" }}
      />
    </div>
  );
}
