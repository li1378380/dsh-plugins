import { defineTool } from "@deepseek-ai/dsh-tools";
import { searchFiles } from "./core.mjs";

export const name = "dsh-file-search";
export const inject = ["tools"];

const RENDER = (_args, value) => [{ type: "text", text: JSON.stringify(value, null, 2) }];

export function apply(ctx) {
  ctx.tools.register(
    defineTool({
      name: "file_search",
      description:
        "Full-text search across common local folders (D:\\Code, Desktop, Downloads, the DSH workspace by default). " +
        "Searches text files only (skips binaries, .git, node_modules), returns file paths with matched lines and optional context. " +
        "Read-only, zero-dependency, local only. Use it instead of hand-written find/grep commands when looking for local files or code.",
      parameters: {
        query: {
          type: "string",
          description: "Keywords separated by spaces (Chinese punctuation also works as a separator). Case-insensitive substring match.",
          required: true,
        },
        paths: {
          type: "string",
          description: "Optional: comma/semicolon-separated directories to search instead of the defaults.",
        },
        ext: {
          type: "string",
          description: "Optional: comma-separated extensions to include, e.g. \"py,md\" (default: common text extensions).",
        },
        limit: {
          type: "integer",
          description: "Max matched files returned, 1..100. Default 20.",
        },
        maxHitsPerFile: {
          type: "integer",
          description: "Max snippets per file, 1..20. Default 3.",
        },
        context: {
          type: "integer",
          description: "Context lines around each hit, 0..3. Default 0.",
        },
      },
      output: { schema: { type: "json" }, render: RENDER },
      async execute(args) {
        try {
          return searchFiles({
            query: args.query,
            paths: args.paths,
            ext: args.ext,
            limit: args.limit,
            maxHitsPerFile: args.maxHitsPerFile,
            context: args.context,
          });
        } catch (error) {
          return { ok: false, error: error instanceof Error ? error.message : String(error) };
        }
      },
    }),
  );
}
