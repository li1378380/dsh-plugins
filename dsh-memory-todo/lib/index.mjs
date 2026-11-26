import { defineTool } from "@deepseek-ai/dsh-tools";
import { addTodo, doneTodo, listTodos } from "./core.mjs";

export const name = "dsh-memory-todo";
export const inject = ["tools"];

const RENDER = (_args, value) => [{ type: "text", text: JSON.stringify(value, null, 2) }];

export function apply(ctx) {
  ctx.tools.register(
    defineTool({
      name: "todo_list",
      description:
        "List items from the cross-session todo file (~/.memory/projects/active/todo.md). " +
        "Open items are the things to pick up when a new conversation starts. Read-only.",
      parameters: {
        status: {
          type: "string",
          description: "\"open\" (default), \"done\", or \"all\".",
        },
      },
      output: { schema: { type: "json" }, render: RENDER },
      async execute(args) {
        try {
          return listTodos({ status: args.status });
        } catch (error) {
          return { ok: false, error: error instanceof Error ? error.message : String(error) };
        }
      },
    }),
  );

  ctx.tools.register(
    defineTool({
      name: "todo_add",
      description:
        "Append one item to the cross-session todo file and return its id. " +
        "Use it whenever the user asks to remember a task for later or a follow-up appears mid-task.",
      parameters: {
        text: { type: "string", description: "What needs to be done.", required: true },
      },
      output: { schema: { type: "json" }, render: RENDER },
      async execute(args) {
        try {
          return addTodo({ text: args.text });
        } catch (error) {
          return { ok: false, error: error instanceof Error ? error.message : String(error) };
        }
      },
    }),
  );

  ctx.tools.register(
    defineTool({
      name: "todo_done",
      description:
        "Mark one todo item as done by id, recording today's date. Returns the updated item; " +
        "repeating it on a finished item is harmless (alreadyDone: true).",
      parameters: {
        id: { type: "integer", description: "Item id shown by todo_list (e.g. 3).", required: true },
      },
      output: { schema: { type: "json" }, render: RENDER },
      async execute(args) {
        try {
          return doneTodo({ id: args.id });
        } catch (error) {
          return { ok: false, error: error instanceof Error ? error.message : String(error) };
        }
      },
    }),
  );
}
