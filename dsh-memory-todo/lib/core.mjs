import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { homedir } from "node:os";

/** 记忆库根目录；可用 DSH_MEMORY_DIR 覆盖（测试/迁移时用）。 */
export const MEMORY_DIR = process.env.DSH_MEMORY_DIR || join(homedir(), ".memory");
/** 待办文件固定位置（随记忆库一起备份、一起 lint）。 */
export const TODO_PATH = process.env.DSH_TODO_PATH || join(MEMORY_DIR, "projects", "active", "todo.md");

const HEADER = `---
title: 待办清单
date: {{date}}
type: project
salience: 1
last_access: {{date}}
tags: [todo]
summary: 手头待办清单，由 dsh-memory-todo 维护；开新对话先看这里。
---

# 待办清单

> 由 \`dsh-memory-todo\` 维护，勿改行首结构（\`- [ ] #id 日期 · 内容\`）。
`;

const ITEM_RE = /^- \[( |x)\] #(\d+) (\d{4}-\d{2}-\d{2}) · (.+?)(?:（完成 (\d{4}-\d{2}-\d{2})）)?\s*$/;

function pad(n) {
  return String(n).padStart(2, "0");
}

export function todayLocal(date = new Date()) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function renderItem(item) {
  const mark = item.status === "done" ? "x" : " ";
  const done = item.status === "done" && item.done ? `（完成 ${item.done}）` : "";
  return `- [${mark}] #${item.id} ${item.created} · ${item.text}${done}`;
}

function ensureFile(path) {
  if (existsSync(path)) return;
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, HEADER.replaceAll("{{date}}", todayLocal()), "utf8");
}

/** 读取待办文件（只读）。 */
export function readTodo({ path = TODO_PATH } = {}) {
  const result = { ok: true, path, exists: existsSync(path), items: [], open: 0, done: 0, total: 0 };
  if (!result.exists) return result;
  const text = readFileSync(path, "utf8");
  for (const line of text.split(/\r?\n/)) {
    const m = ITEM_RE.exec(line);
    if (!m) continue;
    result.items.push({
      id: Number(m[2]),
      status: m[1] === "x" ? "done" : "open",
      created: m[3],
      text: m[4].trim(),
      done: m[5] ?? null,
    });
  }
  result.total = result.items.length;
  result.open = result.items.filter((it) => it.status === "open").length;
  result.done = result.total - result.open;
  return result;
}

/** 列待办，status 取 open / done / all。 */
export function listTodos({ status = "open", path = TODO_PATH } = {}) {
  const filter = ["open", "done", "all"].includes(status) ? status : "open";
  const all = readTodo({ path });
  const items = filter === "all" ? all.items : all.items.filter((it) => it.status === filter);
  return {
    ok: true,
    path,
    status: filter,
    open: all.open,
    done: all.done,
    total: all.total,
    items,
  };
}

/** 新增一条待办，返回新条目。 */
export function addTodo({ text, path = TODO_PATH } = {}) {
  const content = String(text ?? "").trim();
  if (!content) return { ok: false, path, error: "text 不能为空" };
  ensureFile(path);
  const current = readTodo({ path });
  const id = current.items.reduce((max, it) => Math.max(max, it.id), 0) + 1;
  const item = { id, status: "open", created: todayLocal(), text: content, done: null };
  let body = readFileSync(path, "utf8");
  if (!body.endsWith("\n")) body += "\n";
  if (!body.includes("- [ ]") && !body.includes("- [x]")) body += "\n";
  writeFileSync(path, `${body}${renderItem(item)}\n`, "utf8");
  return { ok: true, path, item };
}

/** 按 id 标记完成。 */
export function doneTodo({ id, path = TODO_PATH } = {}) {
  const target = Number(id);
  if (!Number.isInteger(target) || target <= 0) {
    return { ok: false, path, error: "id 必须是正整数" };
  }
  if (!existsSync(path)) return { ok: false, path, error: `待办文件不存在：${path}` };
  const text = readFileSync(path, "utf8");
  let found = null;
  let alreadyDone = false;
  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i += 1) {
    const m = ITEM_RE.exec(lines[i]);
    if (!m || Number(m[2]) !== target) continue;
    found = {
      id: target,
      status: m[1] === "x" ? "done" : "open",
      created: m[3],
      text: m[4].trim(),
      done: m[5] ?? null,
    };
    if (found.status === "done") {
      alreadyDone = true;
      break;
    }
    found.status = "done";
    found.done = todayLocal();
    lines[i] = renderItem(found);
    writeFileSync(path, lines.join("\n"), "utf8");
    break;
  }
  if (!found) return { ok: false, path, error: `没有 id=#${target} 的待办` };
  if (alreadyDone) return { ok: true, path, item: found, alreadyDone: true };
  return { ok: true, path, item: found };
}
