import { defineTool } from "@deepseek-ai/dsh-tools";
import { backup, status } from "./core.mjs";

export const name = "dsh-memory-tools";
export const inject = ["tools"];

const RENDER = (_args, value) => [{ type: "text", text: JSON.stringify(value, null, 2) }];

export function apply(ctx) {
  ctx.tools.register(
    defineTool({
      name: "memory_backup",
      description:
        "Back up the long-term memory directory (~/.memory) into a timestamped local folder and prune older backups. " +
        "Pure local file copy — no network, no external service, never touches the live memory files. " +
        "Use it before risky changes (plugin upgrades, migration) or periodically for safety.",
      parameters: {
        keep: {
          type: "integer",
          description: "How many recent backups to keep, 1..60. Default 7.",
        },
      },
      output: { schema: { type: "json" }, render: RENDER },
      async execute(args) {
        const keep = Math.min(60, Math.max(1, Number(args.keep ?? 7) || 7));
        try {
          return backup({ keep });
        } catch (error) {
          return { ok: false, error: error instanceof Error ? error.message : String(error) };
        }
      },
    }),
  );

  ctx.tools.register(
    defineTool({
      name: "memory_status",
      description:
        "Report a snapshot of the long-term memory library: page count, log.md entry count, the last log entry, " +
        "whether today already has a digest entry, and the newest backup. Read-only; useful before wrapping up a session.",
      parameters: {},
      output: { schema: { type: "json" }, render: RENDER },
      async execute() {
        try {
          return status();
        } catch (error) {
          return { ok: false, error: error instanceof Error ? error.message : String(error) };
        }
      },
    }),
  );
}
