import { mkdtempSync, writeFileSync, mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

const tmp = mkdtempSync(join(tmpdir(), "file-search-"));
const root = join(tmp, "docs");
mkdirSync(join(root, "sub"), { recursive: true });
writeFileSync(join(root, "a.py"), "x = 1\nfor i in range(3):\n    print(i)\n", "utf8");
writeFileSync(join(root, "sub", "b.md"), "# 标题\n这里有 for 循环\n", "utf8");
writeFileSync(join(root, "c.txt"), "nothing here", "utf8");
mkdirSync(join(root, ".git"), { recursive: true });
writeFileSync(join(root, ".git", "d.md"), "for 应该被跳过", "utf8");
writeFileSync(join(root, "bin.dat"), Buffer.from([0, 1, 2, 70, 79, 82]));

const core = await import(new URL("../lib/core.mjs", import.meta.url).href);

let failures = 0;
function check(name, cond, extra) {
  if (cond) console.log(`ok   ${name}`);
  else {
    failures += 1;
    console.error(`FAIL ${name}`, extra === undefined ? "" : JSON.stringify(extra).slice(0, 400));
  }
}

// 1) 基本搜索
const r1 = core.searchFiles({ query: "for", paths: [root] });
check("命中两个文本文件", r1.ok && r1.matchedFiles === 2, r1);
check("跳过 .git", !JSON.stringify(r1.results).includes(".git"), r1.results);
check("跳过二进制", !JSON.stringify(r1.results).includes("bin.dat"), r1.results);

// 2) ext 过滤
const r2 = core.searchFiles({ query: "for", paths: [root], ext: "py" });
check("ext 只搜 py", r2.matchedFiles === 1 && r2.results[0].path.endsWith("a.py"), r2);

// 3) 中文与上下文
const r3 = core.searchFiles({ query: "循环", paths: [root], context: 1 });
check("中文命中", r3.ok && r3.matchedFiles === 1, r3);
check("上下文带行号", r3.results[0].hits[0].snippet.includes("→"), r3.results[0]);

// 4) 边界
check("空 query 报错", core.searchFiles({ query: "  ", paths: [root] }).ok === false);
check("目录不存在报错", core.searchFiles({ query: "x", paths: [join(tmp, "nope")] }).ok === false);

// 5) 真实目录冒烟（只读）
const real = core.searchFiles({ query: "for", limit: 5, maxHitsPerFile: 1 });
check("真实目录可搜索", real.ok && real.scannedFiles > 0, { scanned: real.scannedFiles, matched: real.matchedFiles });

console.log(`\n${failures === 0 ? "ALL PASS" : `${failures} FAILED`}`);
rmSync(tmp, { recursive: true, force: true });
process.exitCode = failures === 0 ? 0 : 1;
