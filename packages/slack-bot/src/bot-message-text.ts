/**
 * The readable content of a bot's Slack message, flattened to plain text.
 *
 * Integrations such as Google Cloud Monitoring post an empty or one-line `text`
 * and put the alert itself in legacy `attachments` or Block Kit `blocks`. The
 * channel trigger matches automations on this text and hands it to the agent.
 */

import type { SlackMessageAttachment } from "@open-inspect/shared/slack";

export interface BotMessage {
  text?: string;
  attachments?: SlackMessageAttachment[];
  blocks?: unknown[];
}

type Piece = string | undefined;

/**
 * Join a bot message's text, attachments and blocks, one piece per line. Empty
 * pieces are dropped, and so are exact repeats, since apps often send the same
 * string as the `text` fallback and again in their blocks.
 */
export function botMessageText(message: BotMessage): string {
  const pieces = [
    message.text,
    ...(message.attachments ?? []).flatMap(attachmentText),
    ...(message.blocks ?? []).flatMap(blockText),
  ];
  const kept = new Set<string>();
  for (const piece of pieces) {
    const trimmed = piece?.trim();
    if (trimmed) kept.add(trimmed);
  }
  return [...kept].join("\n");
}

/** `fallback` is Slack's plain rendering of the rest, so it is read only when the rest is empty. */
function attachmentText(attachment: SlackMessageAttachment): Piece[] {
  const pieces = [
    attachment.pretext,
    labelled(attachment.title, attachment.title_link, (title, link) => `${title} (${link})`),
    attachment.text,
    ...(attachment.fields ?? []).map((field) =>
      labelled(field.title, field.value, (title, value) => `${title}: ${value}`)
    ),
    attachment.footer,
  ];
  return pieces.some((piece) => piece?.trim()) ? pieces : [attachment.fallback];
}

/** Both parts formatted together, or whichever one is present. */
function labelled(a: Piece, b: Piece, both: (a: string, b: string) => string): Piece {
  return a && b ? both(a, b) : a || b;
}

/** Text a person reads in a block. Images, buttons and dividers carry none worth matching. */
function blockText(block: unknown): Piece[] {
  if (!isRecord(block)) return [];
  switch (block.type) {
    case "header":
    case "section":
      return [textOf(block.text), ...records(block.fields).map(textOf)];
    case "context":
      return records(block.elements).map(textOf);
    case "rich_text":
      return records(block.elements).flatMap(richTextLines);
    default:
      return [];
  }
}

/** A rich text section's inline runs make one line. A list holds one section per item. */
function richTextLines(element: Record<string, unknown>): Piece[] {
  if (element.type === "rich_text_list") return records(element.elements).flatMap(richTextLines);
  return [records(element.elements).map(inlineText).join("")];
}

function inlineText(run: Record<string, unknown>): string {
  const text = typeof run.text === "string" ? run.text : undefined;
  if (run.type !== "link") return text ?? "";
  const url = typeof run.url === "string" ? run.url : undefined;
  return labelled(text, url, (label, href) => `${label} (${href})`) ?? "";
}

function textOf(value: unknown): Piece {
  return isRecord(value) && typeof value.text === "string" ? value.text : undefined;
}

function records(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value) ? value.filter(isRecord) : [];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
