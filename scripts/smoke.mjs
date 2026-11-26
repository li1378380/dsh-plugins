// Local smoke test: load every plugin with a stubbed ctx and verify registered tool shapes.
const plugins = [
  ["dsh-memory-tools", "../dsh-memory-tools/lib/index.mjs"],
  ["dsh-memory-lint", "../dsh-memory-lint/lib/index.mjs"],
  ["dsh-memory-search", "../dsh-memory-search/lib/index.mjs"],
  ["dsh-session-search", "../dsh-session-search/lib/index.mjs"],
  ["dsh-memory-todo", "../dsh-memory-todo/lib/index.mjs"],
  ["dsh-version-guard", "../dsh-version-guard/lib/index.mjs"],
  ["dsh-screen-clip", "../dsh-screen-clip/lib/index.mjs"],
];

for (const [pkg, modulePath] of plugins) {
  const mod = await import(modulePath);
  const tools = [];
  const ctx = { tools: { register: (tool) => tools.push(tool) } };
  mod.apply(ctx);
  console.log(`\n=== ${pkg} ===`);
  console.log("name:", mod.name, "| inject:", JSON.stringify(mod.inject));
  console.log("registered:", tools.map((t) => t.name).join(", ") || "(none)");
  for (const tool of tools) {
    const params = Object.keys(tool.parameters ?? {});
    const required = Object.entries(tool.parameters ?? {})
      .filter(([, v]) => v && v.required)
      .map(([k]) => k);
    console.log(
      ` - ${tool.name} | params=[${params}] required=[${required}] | output=${tool.output?.schema?.type} | execute=${typeof tool.execute}`,
    );
    const rendered = tool.output?.render?.({}, { ok: true });
    console.log(`   render probe: ${JSON.stringify(rendered)}`);
  }
}

// 只读调用：真实记忆库（不会修改任何东西）
process.env.DSH_MEMORY_DIR = process.env.DSH_MEMORY_DIR || "";
const toolsMod = await import("../dsh-memory-tools/lib/core.mjs");
console.log("\n--- live memory_status ---");
console.log(JSON.stringify(toolsMod.status(), null, 2));

const lintMod = await import("../dsh-memory-lint/lib/core.mjs");
console.log("\n--- live memory_lint ---");
console.log(JSON.stringify(lintMod.lint(), null, 2));

const searchMod = await import("../dsh-memory-search/lib/core.mjs");
console.log("\n--- live memory_search (\u80cc\u5355\u8bcd) ---");
console.log(JSON.stringify(searchMod.search({ query: "\u80cc\u5355\u8bcd", limit: 3, maxHitsPerFile: 1 }), null, 2));

const sessionMod = await import("../dsh-session-search/lib/core.mjs");
const sessionResult = sessionMod.searchSessions({ query: "\u63d2\u4ef6", limit: 2, days: 7, maxSessions: 4 });
console.log("\n--- live session_search (\u63d2\u4ef6) key fields ---");
console.log(JSON.stringify({ ok: sessionResult.ok, scanned: sessionResult.scanned, matched: sessionResult.matchedSessions, results: sessionResult.results?.map((r) => r.id) }, null, 2));

const todoMod = await import("../dsh-memory-todo/lib/core.mjs");
console.log("\n--- live todo_list ---");
console.log(JSON.stringify(todoMod.listTodos({ status: "all" }), null, 2));

const guardMod = await import("../dsh-version-guard/lib/core.mjs");
const guardResult = await guardMod.check({ hostVersion: "0.2.2-rc.3" });
console.log("\n--- live dsh_version_check summary ---");
console.log(JSON.stringify({ ok: guardResult.ok, hostVersion: guardResult.hostVersion, summary: guardResult.summary, issues: guardResult.issues }, null, 2));

const clipMod = await import("../dsh-screen-clip/lib/core.mjs");
const shot = clipMod.capture({ mode: "full" });
console.log("\n--- live screen_capture ---");
console.log(JSON.stringify({ ok: shot.ok, path: shot.path, width: shot.width, height: shot.height, bytes: shot.bytes, error: shot.error }, null, 2));
const clip = clipMod.clipboardRead();
console.log("\n--- live clipboard_read ---");
console.log(JSON.stringify({ ok: clip.ok, length: clip.length, error: clip.error }, null, 2));
