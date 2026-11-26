import { defineTool } from "@deepseek-ai/dsh-tools";
import { check } from "./core.mjs";

export const name = "dsh-version-guard";
export const inject = ["tools"];

const RENDER = (_args, value) => [{ type: "text", text: JSON.stringify(value, null, 2) }];

export function apply(ctx) {
  ctx.tools.register(
    defineTool({
      name: "dsh_version_check",
      description:
        "Check a DSH profile for plugins that the loader would silently disable: reads the host dsh version, " +
        "then verifies every installed profile dependency's engines.dsh range against it, flags dependencies that are " +
        "not in dsh.profile.bundles (installed but never loaded), and missing/unresolved packages. Read-only, local only. " +
        "Optionally compares the host with npm dist-tags (checkRegistry=true, needs network). " +
        "Run it after installing or upgrading plugins.",
      parameters: {
        profile: {
          type: "string",
          description: "Profile name under ~/.dsh/profiles. Omit to use the current profile.",
        },
        hostVersion: {
          type: "string",
          description: "Override the host dsh version (default: read from the installed app).",
        },
        checkRegistry: {
          type: "boolean",
          description: "Also fetch npm dist-tags for @deepseek-ai/dsh to compare with the host version. Default false (no network).",
        },
        onlyIssues: {
          type: "boolean",
          description: "Return only incompatible / missing / unresolved entries. Default false (full list).",
        },
      },
      output: { schema: { type: "json" }, render: RENDER },
      async execute(args) {
        try {
          return await check({
            profile: args.profile,
            hostVersion: args.hostVersion,
            checkRegistry: Boolean(args.checkRegistry),
            onlyIssues: Boolean(args.onlyIssues),
          });
        } catch (error) {
          return { ok: false, error: error instanceof Error ? error.message : String(error) };
        }
      },
    }),
  );
}
