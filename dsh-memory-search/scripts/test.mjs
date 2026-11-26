import { mkdtempSync, writeFileSync, mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

const tmp = mkdtempSync(join(tmpdir(), "mem-search-"));
const memDir = join(tmp, "memory");
mkdirSync(join(memDir, "user"), { recursive: true });
mkdirSync(join(memDir, "skills"), { recursive: true });

writeFileSync(
  join(memDir, "index.md"),
  [
    "# Memory Index",
    "",
    "- [user/preferences.md](user/preferences.md) — 爸的偏好 `salience: 2`",
    "- [skills/ffmpeg.md](skills/ffmpeg.md) — ffmpeg 用法 `salience: 2`",
    "",
  ].join("\n"),
  "utf8",
);

writeFileSync(
  join(memDir, "user", "preferences.md"),
  [
    "---",
    "title: 爸的偏好",
    "type: user",
    "salience: 2",
    "summary: 偏好与学习计划",
    "---",
    "",
    "# 偏好",
    "",
    "- 学编程：Python 起步",
    "- 背单词用墨墨",
    "- 背单词每天打卡",
    "",
  ].join("\n"),
  "utf8",
);

writeFileSync(
  join(memDir, "skills", "ffmpeg.md"),
  [
    "---",
    "title: ffmpeg 用法",
    "type: skill",
    "salience: 2",
    "summary: 媒体转码工具",
    "---",
    "",
    "转码命令见下。",
    "",
  ].join("\n"),
  "utf8",
);

writeFileSync(
  join(memDir, "skills", "tools.md"),
  [
    "---",
    "title: 工具链",
    "type: skill",
    "salience: 2",
    "summary: 常用工具",
    "---",
    "",
    "ffmpeg 转码",
    "不相关的一行",
    "",
  ].join("\n"),
  "utf8",
);

writeFileSync(
  join(memDir, "log.md"),
  [
    "# Memory Log",
    "",
    "## [2026-11-20] build | 插件",
    "",
    "- 今天造了检索插件，背单词相关的不多。",
    "",
  ].join("\n"),
  "utf8",
);

process.env.DSH_MEMORY_DIR = memDir;
const core = await import(new URL("../lib/core.mjs", import.meta.url).href);

let failures = 0;
function check(name, cond, extra) {
  if (cond) {
    console.log(`ok   ${name}`);
  } else {
    failures += 1;
    console.error(`FAIL ${name}`, extra === undefined ? "" : JSON.stringify(extra));
  }
}

// 1) 中文关键词
const r1 = core.search({ query: "背单词" });
check("中文关键词有命中", r1.ok && r1.matchedFiles >= 1, r1);
check("preferences 排第一", r1.results[0]?.path === "user/preferences.md", r1.results.map((r) => r.path));
check("正文两行都计数", r1.results[0]?.hitCount === 2, r1.results[0]);

// 2) 多个关键词：相关文件分更高
const r2 = core.search({ query: "背单词 墨墨" });
check("多词查询仍以 preferences 为首", r2.results[0]?.path === "user/preferences.md", r2.results);

// 3) path 前缀过滤
const r3 = core.search({ query: "ffmpeg", pathPrefix: "skills/" });
check("path 过滤只搜 skills/", r3.results.every((r) => r.path.startsWith("skills/")), r3.results);

// 4) 文件名命中优先于正文命中
const r4 = core.search({ query: "ffmpeg" });
const ffmpegIndex = r4.results.findIndex((r) => r.path === "skills/ffmpeg.md");
const toolsIndex = r4.results.findIndex((r) => r.path === "skills/tools.md");
check("文件名命中排在正文命中前", ffmpegIndex !== -1 && ffmpegIndex < toolsIndex, r4.results);

// 5) context=0 -> 片段只有命中行
const r5 = core.search({ query: "墨墨", context: 0 });
const firstSnippet = r5.results[0]?.hits[0]?.snippet ?? "";
check("context=0 只含一行", firstSnippet.split("\n").length === 1, firstSnippet);
check("片段带命中标记", firstSnippet.startsWith("→"), firstSnippet);

// 6) frontmatter 不计入正文命中行
const r6 = core.search({ query: "偏好" });
check("frontmatter 命中以 title 计分", r6.results[0]?.path === "user/preferences.md", r6.results);
check("frontmatter 行不产生 hits", (r6.results[0]?.hits ?? []).every((h) => h.line > 5), r6.results[0]);

// 7) 正则模式（index.md 也含关键词，属正常命中）
const r7 = core.search({ query: "ffmpeg|墨墨", regex: true });
const paths7 = r7.results.map((r) => r.path);
check(
  "正则命中关键页面",
  r7.ok && paths7.includes("skills/tools.md") && paths7.includes("user/preferences.md"),
  paths7,
);

// 8) 非法输入
check("空 query 报错", core.search({ query: "  " }).ok === false);
check("无效正则报错", core.search({ query: "[", regex: true }).ok === false);
check("目录不存在报错", core.search({ query: "x", memoryDir: join(tmp, "nope") }).ok === false);

// 9) maxHitsPerFile / limit 截断
const r9 = core.search({ query: "背单词", limit: 1 });
check("limit=1 截断", r9.returned === 1 && r9.truncated === true, r9);
const r10 = core.search({ query: "x", maxHitsPerFile: 1 });
check("maxHitsPerFile 不越界", r10.results.every((r) => r.hits.length <= 1));

// 10) 真实记忆库冒烟（只读、显式指定目录，避免被 DSH_MEMORY_DIR 带偏）
const real = core.search({ query: "记忆", limit: 3, memoryDir: join(process.env.USERPROFILE ?? tmp, ".memory") });
check("真实记忆库可检索", real.ok && real.scanned > 0 && real.matchedFiles > 0, real);
console.log("\n真实记忆库样例：", JSON.stringify(real.results.map((r) => `${r.path}(${r.score})`), null, 0));
console.log(`\n${failures === 0 ? "ALL PASS" : `${failures} FAILED`}`);

rmSync(tmp, { recursive: true, force: true });
process.exitCode = failures === 0 ? 0 : 1;
