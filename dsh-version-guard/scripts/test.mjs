import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

const tmp = mkdtempSync(join(tmpdir(), "version-guard-"));
const dshHome = join(tmp, "dshhome");
const profileDir = join(dshHome, "profiles", "desk");

function writePkg(dir, pkg) {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "package.json"), JSON.stringify(pkg, null, 2), "utf8");
}

writePkg(profileDir, {
  name: "dsh-profile-desk",
  private: true,
  dependencies: {
    "dsh-a": "1.0.0",
    "dsh-b": "1.0.0",
    "dsh-c": "1.0.0",
    "dsh-d": "1.0.0",
  },
  dsh: { profile: { bundles: ["@deepseek-ai/dsh-base", "dsh-a", "dsh-b"] } },
});
writePkg(join(profileDir, "node_modules", "dsh-a"), {
  name: "dsh-a",
  version: "1.0.0",
  engines: { dsh: ">=0.2.2-rc.1 <0.2.3-0" },
});
writePkg(join(profileDir, "node_modules", "dsh-b"), {
  name: "dsh-b",
  version: "2.0.0",
  engines: { dsh: "^0.2.2-rc.4" },
});
// dsh-c 故意不建 node_modules（missing）
writePkg(join(profileDir, "node_modules", "dsh-d"), {
  name: "dsh-d",
  version: "1.0.0",
  engines: { dsh: ">=0.2.2-rc.1 <0.2.3-0" },
});

process.env.DSH_HOME = dshHome;
const core = await import(new URL("../lib/core.mjs", import.meta.url).href);

let failures = 0;
function check(name, cond, extra) {
  if (cond) {
    console.log(`ok   ${name}`);
  } else {
    failures += 1;
    console.error(`FAIL ${name}`, extra === undefined ? "" : JSON.stringify(extra).slice(0, 500));
  }
}

// 1) semver
check("compare rc.3 > rc.1", core.compareVersions("0.2.2-rc.3", "0.2.2-rc.1") > 0);
check("compare 0.2.3-0 > rc.3", core.compareVersions("0.2.3-0", "0.2.2-rc.3") > 0);
check("satisfies 区间", core.satisfies("0.2.2-rc.3", ">=0.2.2-rc.1 <0.2.3-0"));
check("satisfies 下界", core.satisfies("0.2.2-rc.1", ">=0.2.2-rc.1 <0.2.3-0"));
check("satisfies 上界排除", !core.satisfies("0.2.3-0", ">=0.2.2-rc.1 <0.2.3-0"));
check("satisfies 低于下界", !core.satisfies("0.2.1", ">=0.2.2-rc.1 <0.2.3-0"));
check("satisfies caret", core.satisfies("0.2.5", "^0.2.0-rc.1") && !core.satisfies("0.3.0", "^0.2.0-rc.1"));
check("satisfies tilde", core.satisfies("1.2.9", "~1.2.3") && !core.satisfies("1.3.0", "~1.2.3"));
check("satisfies 精确", core.satisfies("1.2.3", "1.2.3") && !core.satisfies("1.2.4", "1.2.3"));
check("satisfies 通配", core.satisfies("9.9.9", "*"));

// 2) profile 检查
const r = await core.check({ hostVersion: "0.2.2-rc.3", profile: "desk" });
check("check ok", r.ok === true, r);
const byName = Object.fromEntries((r.results ?? []).map((it) => [it.name, it]));
check("兼容插件 ok", byName["dsh-a"]?.status === "ok", byName["dsh-a"]);
check("不兼容插件被标记", byName["dsh-b"]?.status === "incompatible", byName["dsh-b"]);
check("缺失依赖被标记", byName["dsh-c"]?.status === "missing", byName["dsh-c"]);
check("未启用插件被标记", byName["dsh-d"]?.status === "not-activated", byName["dsh-d"]);
check("内置 bundle 被识别", byName["@deepseek-ai/dsh-base"]?.status === "builtin", byName["@deepseek-ai/dsh-base"]);
check("summary 计数", r.summary.incompatible === 1 && r.summary.missing === 1 && r.summary.notActivated === 1, r.summary);
check("issues 只含有问题的", r.issues.length === 2, r.issues);

const only = await core.check({ hostVersion: "0.2.2-rc.3", profile: "desk", onlyIssues: true });
check("onlyIssues 生效", only.results.length === 2 && only.results.every((it) => it.problem), only.results);

// 3) 参数错误
const bad = await core.check({ hostVersion: "0.2.2-rc.3", profile: "nope" });
check("不存在的 profile 报错", bad.ok === false, bad);

// 4) 真实 profile 冒烟（用 hostVersion 跳过 asar 读取；只读）
const real = await core.check({ hostVersion: "0.2.2-rc.3" });
check("真实 profile 可检查", real.ok === true && real.summary.total > 10, real.summary ?? real);

console.log(`\n${failures === 0 ? "ALL PASS" : `${failures} FAILED`}`);
rmSync(tmp, { recursive: true, force: true });
process.exitCode = failures === 0 ? 0 : 1;
