import { defineTool } from "@deepseek-ai/dsh-tools";
import { lint } from "./core.mjs";

export const name = "dsh-memory-lint";
export const inject = ["tools"];

export function apply(ctx) {
  ctx.tools.register(
    defineTool({
      name: "memory_lint",
      description:
        "Check the long-term memory library structure: frontmatter fields (title/type/salience/summary) on every page, " +
        "consistency between index.md routes and real files (orphan pages / dead index links), and dead body links between pages. " +
        "Read-only, local only. Run it during periodic consolidation.",
      parameters: {},
      output: {
        schema: { type: "json" },
        render: (_args, value) => [{ type: "text", text: JSON.stringify(value, null, 2) }],
      },
      async execute() {
        try {
          return lint();
        } catch (error) {
          return { ok: false, error: error instanceof Error ? error.message : String(error) };
        }
      },
    }),
  );
}
