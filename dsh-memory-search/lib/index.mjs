import { defineTool } from "@deepseek-ai/dsh-tools";
import { search } from "./core.mjs";

export const name = "dsh-memory-search";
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
      name: "memory_search",
      description:
        "Full-text search over the long-term memory library (~/.memory). Keyword scoring: file path hits > frontmatter " +
        "title/summary hits > body line hits, so a whole page ranks above a passing mention. Returns the best matching " +
        "files with matched line numbers and a small context window, ready to cite. Read-only, zero-dependency, local only. " +
        "Use it when recalling what the memory library says about a topic, instead of guessing or grepping file by file.",
      parameters: {
        query: {
          type: "string",
          description:
            "Keywords separated by spaces (Chinese punctuation also works as a separator). Case-insensitive substring match; Chinese is supported.",
          required: true,
        },
        limit: {
          type: "integer",
          description: "Max number of files returned, 1..20. Default 8.",
        },
        context: {
          type: "integer",
          description: "Context lines around each hit, 0..5. Default 1.",
        },
        maxHitsPerFile: {
          type: "integer",
          description: "Max snippets returned per file, 1..10. Default 3.",
        },
        path: {
          type: "string",
          description: "Only search files whose relative path starts with this prefix, e.g. \"user/\" or \"log.md\".",
        },
        regex: {
          type: "boolean",
          description: "Treat query as a JavaScript regular expression (case-insensitive) instead of keyword terms.",
        },
      },
      output: { schema: { type: "json" }, render: RENDER },
      async execute(args) {
        try {
          return search({
            query: args.query,
            limit: intArg(args.limit, 8),
            context: intArg(args.context, 1),
            maxHitsPerFile: intArg(args.maxHitsPerFile, 3),
            pathPrefix: args.path,
            regex: Boolean(args.regex),
          });
        } catch (error) {
          return { ok: false, error: error instanceof Error ? error.message : String(error) };
        }
      },
    }),
  );
}
