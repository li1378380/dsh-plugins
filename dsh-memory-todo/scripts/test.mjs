import { mkdtempSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

const tmp = mkdtempSync(join(tmpdir(), "memory-todo-"));
const memDir = join(tmp, "memory");
mkdirSync(memDir, { recursive: true });

process.env.DSH_MEMORY_DIR = memDir;
const core = await import(new URL("../lib/core.mjs", import.meta.url).href);
const TODO = join(memDir, "projects", "active", "todo.md");

let failures = 0;
function check(name, cond, extra) {
  if (cond) {
    console.log(`ok   ${name}`);
  } else {
    failures += 1;
    console.error(`FAIL ${name}`, extra === undefined ? "" : JSON.stringify(extra).slice(0, 500));
  }
}

// 1) 空库
const l0 = core.listTodos();
check("空库 open=0", l0.ok && l0.total === 0, l0);

// 2) 新增
const a1 = core.addTodo({ text: "造 dsh-session-search 插件" });
const a2 = core.addTodo({ text: "写 README" });
check("新增返回 id 自增", a1.ok && a1.item.id === 1 && a2.item.id === 2, [a1, a2]);

// 3) 列表
const l1 = core.listTodos({ status: "open" });
check("open 两条", l1.open === 2 && l1.items.length === 2, l1);

// 4) 文件结构
const text = readFileSync(TODO, "utf8");
check("带 frontmatter", text.startsWith("---\ntitle: 待办清单"), text.slice(0, 80));
check("条目行格式正确", /- \[ \] #1 \d{4}-\d{2}-\d{2} · 造 dsh-session-search 插件/.test(text), text);

// 5) 完成
const d1 = core.doneTodo({ id: 1 });
check("完成 id=1", d1.ok && d1.item.status === "done" && /^\d{4}-\d{2}-\d{2}$/.test(d1.item.done), d1);
const text2 = readFileSync(TODO, "utf8");
check("落盘为 [x] 并带完成日期", /- \[x\] #1 .*（完成 \d{4}-\d{2}-\d{2}）/.test(text2), text2);

// 6) 重复完成
const d2 = core.doneTodo({ id: 1 });
check("重复完成无副作用", d2.ok && d2.alreadyDone === true, d2);

// 7) 边界
check("不存在的 id 报错", core.doneTodo({ id: 99 }).ok === false);
check("空文本报错", core.addTodo({ text: "   " }).ok === false);

// 8) 完成后再加：id 继续自增
const a3 = core.addTodo({ text: "第三条" });
check("新条目 id=3", a3.ok && a3.item.id === 3, a3);
const l2 = core.listTodos({ status: "all" });
check("all 视图 3 条", l2.total === 3 && l2.open === 2 && l2.done === 1, l2);

// 9) 真实记忆库只读冒烟（显式 path，避免被测试环境变量带偏）
const realList = core.readTodo({ path: join(process.env.USERPROFILE ?? tmp, ".memory", "projects", "active", "todo.md") });
check("真实记忆库可读", realList.ok && typeof realList.total === "number", { path: realList.path, total: realList.total });

console.log(`\n${failures === 0 ? "ALL PASS" : `${failures} FAILED`}`);
rmSync(tmp, { recursive: true, force: true });
process.exitCode = failures === 0 ? 0 : 1;
