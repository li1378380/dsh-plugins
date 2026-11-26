import { defineTool } from "@deepseek-ai/dsh-tools";
import { searchSessions } from "./core.mjs";

export const name = "dsh-session-search";
export const inject = ["tools"];

const RENDER = (_args, value) => [{ type: "text", text: JSON.stringify(value, null, 2) }];

function intArg(value, fallback) {
  if (value === undefined || value === null || value === "") return fallback;
  const n = Number(value);
  return Number.isFinite(n) ? Math.trunc(n) : fallback;
}

export function apply(ctx) {
  ctx.tools.register(
    defineTool({
      name: "session_search",
      description:
        "Search past DSH conversations (~/.dsh/sessions/**/session*.jsonl.zstd, zstd-compressed jsonl). " +
        "Matches real user messages and assistant replies across sessions; returns session id, title, time, " +
        "and matched lines with a small context window. Read-only, zero-dependency, local only. " +
        "Use it when you need to recall what was said in an earlier session (e.g. \"what did we decide about X last week\").",
      parameters: {
        query: {
          type: "string",
          description: "Keywords separated by spaces (Chinese punctuation also separates). Case-insensitive substring match; Chinese supported.",
          required: true,
        },
        days: {
          type: "integer",
          description: "Only sessions modified within the last N days, 0 = no limit. Default 30.",
        },
        limit: {
          type: "integer",
          description: "Max sessions returned, 1..20. Default 8.",
        },
        context: {
          type: "integer",
          description: "Context lines around each hit, 0..4. Default 1.",
        },
        maxHitsPerSession: {
          type: "integer",
          description: "Max snippets per session, 1..10. Default 3.",
        },
        role: {
          type: "string",
          description: "\"all\" (default), \"user\" (only real user messages), or \"assistant\" (only assistant replies).",
        },
        session: {
          type: "string",
          description: "Only sessions whose path contains this id fragment, e.g. \"session-06c02661\".",
        },
        maxSessions: {
          type: "integer",
          description: "Max session files to decode, 1..200. Default 40 (newest first).",
        },
      },
      output: { schema: { type: "json" }, render: RENDER },
      async execute(args) {
        try {
          return searchSessions({
            query: args.query,
            days: intArg(args.days, 30),
            limit: intArg(args.limit, 8),
            context: intArg(args.context, 1),
            maxHitsPerSession: intArg(args.maxHitsPerSession, 3),
            role: args.role,
            session: args.session,
            maxSessions: intArg(args.maxSessions, 40),
          });
        } catch (error) {
          return { ok: false, error: error instanceof Error ? error.message : String(error) };
        }
      },
    }),
  );
}
