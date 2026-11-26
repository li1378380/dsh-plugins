# dsh-memory-search

记忆库全文检索小工具，给 agent 自己在会话里用。零依赖、纯本地只读、无网络。

## 工具

### `memory_search`
在 `~/.memory` 的全部 `.md` 文件里检索关键词，返回最相关的文件与命中片段。

打分规则（简单但够用）：

| 命中位置 | 权重 |
| --- | --- |
| 文件名 / 相对路径 | 每个关键词 +4 |
| frontmatter `title` / `summary` | 每个关键词 +3 |
| 正文行 | 每行命中 +1，多个不同关键词再加；单文件正文分封顶 25 |

所以「整页讲这个主题」的页面会排在「只随口提了一句」的记录前面，超长的 `log.md` 也不会仅靠篇幅霸榜。

参数：

| 参数 | 说明 |
| --- | --- |
| `query`（必填） | 关键词，空格分隔；中文逗号、顿号、分号也能当分隔符；大小写不敏感 |
| `limit` | 返回文件数上限，1..20，默认 8 |
| `context` | 每个命中前后各带几行，0..5，默认 1 |
| `maxHitsPerFile` | 每个文件最多几段命中，1..10，默认 3 |
| `path` | 只搜该相对路径前缀，如 `user/`、`skills/`、`log.md` |
| `regex` | 把 query 当 JS 正则（不区分大小写），可与中文混写 |

返回结构（节选）：

```json
{
  "ok": true,
  "query": "背单词",
  "scanned": 24,
  "matchedFiles": 3,
  "results": [
    {
      "path": "user/preferences.md",
      "kind": "page",
      "title": "爸的偏好",
      "salience": "2",
      "score": 15,
      "hitCount": 2,
      "hits": [{ "line": 12, "snippet": "   11 | ...\n→   12 | - 背单词用墨墨\n   13 | ..." }]
    }
  ]
}
```

`kind` 为 `meta` 表示 `SOUL.md` / `MEMORY.md` / `index.md` / `log.md` / `BOOTSTRAP.md`，其余为 `page`。

## 环境变量

| 变量 | 作用 |
| --- | --- |
| `DSH_MEMORY_DIR` | 覆盖记忆库目录（默认 `~/.memory`） |

## 安装

作为 bundle 装进 profile（`dsh.bundle.patch` 已声明），补进 `package.json` 的 `dependencies` 与 `dsh.profile.bundles` 即可，热加载生效。

开发/调试时用 `link:` 依赖（`file:` 是复制副本，改源码不会同步）；改完源码后动一下 profile 的 `cordis.patch.yml` 触发重载。

## 测试

```powershell
node scripts/test.mjs
```

`lib/core.mjs` 不含宿主依赖，可单独 import 使用。
