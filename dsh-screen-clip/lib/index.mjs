import { defineTool } from "@deepseek-ai/dsh-tools";
import { capture, clipboardRead, clipboardWrite } from "./core.mjs";

export const name = "dsh-screen-clip";
export const inject = ["tools"];

const RENDER = (_args, value) => [{ type: "text", text: JSON.stringify(value, null, 2) }];

export function apply(ctx) {
  ctx.tools.register(
    defineTool({
      name: "screen_capture",
      description:
        "Capture the Windows desktop to a PNG and return its path (use read_image to look at it). " +
        "Modes: \"full\" (primary screen, or a display index) and \"window\" (foreground window). " +
        "Read-only: it never moves the mouse or presses keys. Files go to the temp dir and older shots are pruned.",
      parameters: {
        mode: {
          type: "string",
          description: "\"full\" (default) or \"window\" (the currently focused window).",
        },
        display: {
          type: "integer",
          description: "Display index for full mode, 0 = first screen. Default 0.",
        },
        path: {
          type: "string",
          description: "Optional absolute output path; defaults to a timestamped file in the temp dir.",
        },
      },
      output: { schema: { type: "json" }, render: RENDER },
      async execute(args) {
        try {
          return capture({ mode: args.mode, display: args.display, path: args.path });
        } catch (error) {
          return { ok: false, error: error instanceof Error ? error.message : String(error) };
        }
      },
    }),
  );

  ctx.tools.register(
    defineTool({
      name: "clipboard_read",
      description:
        "Read the current text from the Windows clipboard (up to 1,000,000 chars, truncated otherwise). " +
        "Read-only; binary/image clipboard content yields an empty or partial text.",
      parameters: {
        maxChars: {
          type: "integer",
          description: "Max characters to read, 1..1000000. Default 1000000.",
        },
      },
      output: { schema: { type: "json" }, render: RENDER },
      async execute(args) {
        try {
          return clipboardRead({ maxChars: args.maxChars });
        } catch (error) {
          return { ok: false, error: error instanceof Error ? error.message : String(error) };
        }
      },
    }),
  );

  ctx.tools.register(
    defineTool({
      name: "clipboard_write",
      description:
        "Write text into the Windows clipboard, replacing its current content (UTF-8, multi-line safe). " +
        "Use it to hand a result to the user directly, or to fill a paste target.",
      parameters: {
        text: { type: "string", description: "Text to place on the clipboard.", required: true },
      },
      output: { schema: { type: "json" }, render: RENDER },
      async execute(args) {
        try {
          return clipboardWrite({ text: args.text });
        } catch (error) {
          return { ok: false, error: error instanceof Error ? error.message : String(error) };
        }
      },
    }),
  );
}
