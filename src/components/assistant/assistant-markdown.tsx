"use client";

import Link from "next/link";
import Box from "@mui/material/Box";
import type { ReactNode } from "react";

/**
 * The little markdown the assistant writes: paragraphs, "- " and "1. " lists, **bold**, `code` and links. Rendered
 * as React nodes (never HTML). Only links inside the dashboard ("/...") become links; anything else stays text.
 */
export function AssistantMarkdown({ text, onNavigate }: { text: string; onNavigate?: () => void }) {
  const blocks: ReactNode[] = [];
  let list: { ordered: boolean; items: string[] } | null = null;
  const flush = () => {
    if (!list) return;
    const Tag = list.ordered ? "ol" : "ul";
    blocks.push(
      <Box component={Tag} key={blocks.length} sx={{ pl: 2.5, my: 0.75 }}>
        {list.items.map((item, i) => (
          <li key={i}>{inline(item, onNavigate)}</li>
        ))}
      </Box>,
    );
    list = null;
  };

  for (const raw of text.split("\n")) {
    const line = raw.trimEnd();
    const bullet = /^\s*[-*•]\s+(.*)$/.exec(line);
    const numbered = /^\s*\d+[.)]\s+(.*)$/.exec(line);
    if (bullet || numbered) {
      const ordered = !!numbered;
      if (!list || list.ordered !== ordered) {
        flush();
        list = { ordered, items: [] };
      }
      list.items.push((bullet ?? numbered)![1]!);
      continue;
    }
    flush();
    if (!line.trim()) continue;
    const heading = /^#{1,4}\s+(.*)$/.exec(line);
    blocks.push(
      <Box component="p" key={blocks.length} sx={{ my: 0.75, fontWeight: heading ? 600 : undefined }}>
        {inline(heading ? heading[1]! : line, onNavigate)}
      </Box>,
    );
  }
  flush();
  return <Box sx={{ fontSize: 14, lineHeight: 1.55, wordBreak: "break-word", "& > :first-of-type": { mt: 0 } }}>{blocks}</Box>;
}

const TOKEN = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^)\s]+\))/g;

function inline(text: string, onNavigate?: () => void): ReactNode[] {
  return text.split(TOKEN).map((piece, i) => {
    if (piece.startsWith("**") && piece.endsWith("**") && piece.length > 4) return <strong key={i}>{piece.slice(2, -2)}</strong>;
    if (piece.startsWith("`") && piece.endsWith("`") && piece.length > 2) {
      return (
        <Box component="code" key={i} sx={{ px: 0.5, borderRadius: 0.5, bgcolor: "action.hover", fontSize: 13 }}>
          {piece.slice(1, -1)}
        </Box>
      );
    }
    const link = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(piece);
    if (link) {
      const [, label, href] = link;
      // Internal paths only: no protocol, no "//host".
      if (href!.startsWith("/") && !href!.startsWith("//")) {
        return (
          <Link key={i} href={href!} onClick={onNavigate} style={{ color: "inherit", fontWeight: 600, textDecoration: "underline" }}>
            {label}
          </Link>
        );
      }
      return <span key={i}>{label}</span>;
    }
    return <span key={i}>{piece}</span>;
  });
}
