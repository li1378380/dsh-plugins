import { mkdtempSync, writeFileSync, mkdirSync, rmSync, utimesSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { zstdCompressSync } from "node:zlib";

const tmp = mkdtempSync(join(tmpdir(), "session-search-"));
const sessionsDir = join(tmp, "sessions");
const now = Date.now();
const DAY = 24 * 60 * 60 * 1000;

function writeSession(relDir, events) {
  const full = join(sessionsDir, relDir);
  mkdirSync(full, { recursive: true });
  const jsonl = `${events.map((e) => JSON.stringify(e)).join("\n")}\n`;
  writeFileSync(join(full, "session.v4.jsonl.zstd"), zstdCompressSync(Buffer.from(jsonl, "utf8")));
  return full;
}

writeSession(join("ws--demo--", "session-aaa111"), [
  { type: "session", id: "session-aaa111", createdAt: now - 2 * DAY, cwd: "C:\\work" },
  { type: "session/title", data: { title: "背单词计划" } },
  {
    type: "user/message",
    time: now - 3000,
    data: { content: [{ type: "text", text: "帮我定个背单词计划" }], source: { kind: "user" } },
  },
  {
    type: "user/message",
    time: now - 2000,
    data: { content: [{ type: "text", text: "背单词 注入的噪声消息" }], source: { kind: "time-context" } },
  },
  {
    type: "assistant/message",
    time: now - 1000,
    data: {
      message: {
        content: [
          { type: "reasoning", text: "内部思考不该被搜到" },
          { type: "text", text: "可以用墨墨背单词，每天固定时间" },
        ],
      },
    },
  },
]);

const oldDir = writeSession(join("ws--demo--", "session-bbb222"), [
  { type: "session", id: "session-bbb222", createdAt: now - 40 * DAY },
  { type: "session/title", data: { title: "旧会话" } },
  {
    type: "user/message",
    time: now - 5000,
    data: { content: [{ type: "text", text: "背单词旧事" }], source: { kind: "user" } },
  },
]);
const oldTime = (now - 40 * DAY) / 1000;
utimesSync(join(oldDir, "session.v4.jsonl.zstd"), oldTime, oldTime);

const core = await import(new URL("../lib/core.mjs", import.meta.url).href);

let failures = 0;
function check(name, cond, extra) {
  if (cond) {
    console.log(`ok   ${name}`);
  } else {
    failures += 1;
    console.error(`FAIL ${name}`, extra === undefined ? "" : JSON.stringify(extra).slice(0, 600));
  }
}

// 1) 基本命中
const r1 = core.searchSessions({ query: "背单词", days: 30, sessionsDir });
check("中文关键词命中会话", r1.ok && r1.matchedSessions === 1, r1);
check("会话 id 正确", r1.results?.[0]?.id === "session-aaa111", r1.results?.[0]);
check("标题带回", r1.results?.[0]?.title === "背单词计划", r1.results?.[0]?.title);

// 2) 注入消息 / reasoning 不参与
check("排除注入消息", !JSON.stringify(r1.results).includes("注入的噪声消息"), r1.results);
check("排除 reasoning", !JSON.stringify(r1.results).includes("内部思考不该被搜到"), r1.results);

// 3) role 过滤
const r2 = core.searchSessions({ query: "墨墨", role: "assistant", sessionsDir });
check("assistant 命中", r2.matchedSessions === 1 && r2.results[0].hits[0].role === "assistant", r2);
const r3 = core.searchSessions({ query: "墨墨", role: "user", sessionsDir });
check("user 过滤排除助手回复", r3.matchedSessions === 0, r3);

// 4) days 过滤（旧会话 mtime 40 天前）
const r4 = core.searchSessions({ query: "背单词", days: 7, sessionsDir });
check("days=7 排除旧会话", r4.scanned === 1 && r4.matchedSessions === 1, r4);
const r4b = core.searchSessions({ query: "背单词", days: 0, sessionsDir });
check("days=0 不限时间", r4b.scanned === 2 && r4b.matchedSessions === 2, r4b);

// 5) session 前缀过滤
const r5 = core.searchSessions({ query: "背单词", session: "bbb222", days: 0, sessionsDir });
check("session 前缀过滤", r5.matchedSessions === 1 && r5.results[0].id === "session-bbb222", r5);

// 6) 边界
check("空 query 报错", core.searchSessions({ query: "  ", sessionsDir }).ok === false);
check("目录不存在报错", core.searchSessions({ query: "x", sessionsDir: join(tmp, "nope") }).ok === false);

// 7) 真实会话目录冒烟（只读，限制文件数保证速度）
const real = core.searchSessions({ query: "插件", limit: 2, days: 7, maxSessions: 6 });
check("真实会话目录可检索", real.ok && real.scanned > 0, real);
console.log("\n真实会话样例：", JSON.stringify(real.results?.map((r) => `${r.id}(${r.score})`)));

console.log(`\n${failures === 0 ? "ALL PASS" : `${failures} FAILED`}`);
rmSync(tmp, { recursive: true, force: true });
process.exitCode = failures === 0 ? 0 : 1;
