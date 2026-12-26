"use client";

import { Code, List, Stack, Text } from "@mantine/core";
import { Fragment } from "react";

/** Renders inline **bold** and `code` spans without ever leaking raw markdown syntax. */
export function renderInlineMarkdown(text: string) {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return (
        <strong key={idx} style={{ fontWeight: 600 }}>
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
      return (
        <Code key={idx} fz="0.88em">
          {part.slice(1, -1)}
        </Code>
      );
    }
    return <Fragment key={idx}>{part}</Fragment>;
  });
}

/**
 * Splits smashed inline numbered lists like "Intro: 1. **A** - x 2. **B** - y 3. **C** - z"
 * into clean separate lines so even older or unformatted LLM outputs render cleanly.
 */
function normalizeChatText(raw: string): string {
  const trimmed = (raw || "").trim();
  if (!trimmed) return "";
  // If there are no newlines but there is an inline "1. ... 2. ..." pattern, break before each item
  if (!trimmed.includes("\n") && /(?:^|\s)1\.\s+/.test(trimmed) && /\s2\.\s+/.test(trimmed)) {
    return trimmed.replace(/\s+(?=\d+\.\s+)/g, "\n");
  }
  return trimmed;
}

export function FormattedChatText({
  text,
  inline = false,
}: {
  text: string;
  inline?: boolean;
}) {
  if (inline) {
    return <>{renderInlineMarkdown(text)}</>;
  }

  const normalized = normalizeChatText(text);
  const lines = normalized
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  type Block =
    | { kind: "paragraph"; text: string }
    | { kind: "list"; ordered: boolean; items: string[] };

  const blocks: Block[] = [];
  for (const line of lines) {
    const bulletMatch = line.match(/^[-*•]\s+(.+)$/);
    const numMatch = line.match(/^\d+\.\s+(.+)$/);
    if (bulletMatch || numMatch) {
      const ordered = Boolean(numMatch);
      const itemText = (numMatch ? numMatch[1] : bulletMatch![1]).trim();
      const prev = blocks[blocks.length - 1];
      if (prev && prev.kind === "list" && prev.ordered === ordered) {
        prev.items.push(itemText);
      } else {
        blocks.push({ kind: "list", ordered, items: [itemText] });
      }
    } else {
      blocks.push({ kind: "paragraph", text: line });
    }
  }

  return (
    <Stack gap={8}>
      {blocks.map((block, idx) =>
        block.kind === "paragraph" ? (
          <Text key={idx} fz={14} lh={1.65}>
            {renderInlineMarkdown(block.text)}
          </Text>
        ) : (
          <List
            key={idx}
            type={block.ordered ? "ordered" : "unordered"}
            spacing={6}
            size="sm"
            styles={{ itemLabel: { lineHeight: 1.6 } }}
          >
            {block.items.map((item, i) => (
              <List.Item key={i}>{renderInlineMarkdown(item)}</List.Item>
            ))}
          </List>
        ),
      )}
    </Stack>
  );
}
