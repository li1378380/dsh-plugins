# dsh-memory-lint

记忆库结构检查小工具，给 agent 自己在整理（consolidate）时用。只读、零依赖、无网络。

## 工具

### `memory_lint`

一次检查三类问题：

1. **frontmatter**：每个内容页是否有 `---` 头部，`title` / `type` / `salience` / `summary` 是否齐全，`salience` 是否为 1/2/3；
2. **index 一致性**：`index.md` 列出的路由是否都指向真实文件（死链），是否存在没被 index 列出的孤儿页；
3. **页面互链**：正文里指向本地 `.md` 的链接是否都能解析。

返回 `{ ok, memoryDir, stats, issues }`，`issues` 每条形如：

```json
{ "level": "warn", "page": "user/profile.md", "message": "frontmatter 缺少 summary" }
```

## 环境变量

| 变量 | 作用 |
| --- | --- |
| `DSH_MEMORY_DIR` | 覆盖记忆库目录（默认 `~/.memory`） |

## 测试

```powershell
node scripts/test.mjs
```

只读真实记忆库，不会修改任何文件。
