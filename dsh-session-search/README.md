# dsh-session-search

历史会话检索小工具，给 agent 自己在会话里用。零依赖、纯本地只读、无网络。

## 工具

### `session_search`
搜索过去所有 DSH 会话，返回最相关的会话与命中片段。

数据来源：`~/.dsh/sessions/<workspace 编码>/session-<id>/session.v4.jsonl.zstd`（zstd 压缩的 jsonl）。
只匹配**真人消息**（`user/message` 且 `source.kind === "user"`）与**助手回复**（`assistant/message` 的 text 部分），
时间上下文、审批提示、系统提醒等注入消息会被跳过；思考（reasoning）不参与检索。

参数：

| 参数 | 说明 |
| --- | --- |
| `query`（必填） | 关键词，空格分隔；中文标点也能当分隔符；大小写不敏感 |
| `days` | 只搜最近 N 天修改过的会话，默认 30；`0` 不限 |
| `limit` | 返回会话数，1..20，默认 8 |
| `context` | 命中行前后各带几行，0..4，默认 1 |
| `maxHitsPerSession` | 每个会话最多几段命中，1..10，默认 3 |
| `role` | `all`（默认）/ `user` / `assistant` |
| `session` | 只搜路径包含该片段的会话，如 `session-06c02661` |
| `maxSessions` | 最多解压多少个会话文件（按 mtime 新的优先），1..200，默认 40 |

返回结构（节选）：

```json
{
  "ok": true,
  "query": "背单词",
  "scanned": 12,
  "matchedSessions": 2,
  "results": [
    {
      "id": "session-06c02661-6db9-4c4a-ae40-9b4903be38a0",
      "title": "评价一下现有的ai",
      "cwd": "C:\\Users\\...\\default-workspace",
      "time": "2025-11-04T07:48:13.651Z",
      "score": 5,
      "hitCount": 2,
      "hits": [{ "role": "user", "time": "…", "line": 1, "snippet": "→   1 | …" }]
    }
  ]
}
```

## 环境变量

| 变量 | 作用 |
| --- | --- |
| `DSH_HOME` | DSH 主目录（默认 `~/.dsh`） |
| `DSH_SESSIONS_DIR` | 覆盖会话目录（默认 `$DSH_HOME/sessions`） |

## 安装

作为 bundle 装进 profile（`dsh.bundle.patch` 已声明），补进 `package.json` 的 `dependencies` 与 `dsh.profile.bundles` 即可，热加载生效。

开发/调试时用 `link:` 依赖；改完源码后动一下 profile 的 `cordis.patch.yml` 触发重载。

## 测试

```powershell
node scripts/test.mjs
```
