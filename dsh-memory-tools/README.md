# dsh-memory-tools

记忆库维护小工具，给 agent 自己在会话里用。零依赖、纯本地文件操作、无网络。

## 工具

### `memory_status`
只读快照：记忆目录是否存在、页面（.md）数量、`log.md` 条目数、最后一条记录、**今天是否已经写过 digest**、最新备份目录。
会话收尾前调用一次，就知道有没有漏记。

### `memory_backup`
把 `~/.memory` 完整复制到带时间戳的备份目录（默认 `D:\Backups\memory-YYYYMMDD-HHMMSS`），并按 `keep`（默认 7）清理旧备份。
- 只复制、不移动源文件；
- 只删除本插件创建、命名匹配的备份目录；
- `D:\Backups` 不可写时自动回落到 `<dshHome>\backups`。

## 环境变量

| 变量 | 作用 |
| --- | --- |
| `DSH_MEMORY_DIR` | 覆盖记忆库目录（默认 `~/.memory`） |
| `DSH_MEMORY_BACKUP_DIR` | 覆盖备份根目录（默认 `D:\Backups`） |

## 安装

作为 bundle 装进 profile（`dsh.bundle.patch` 已声明），重启 DSH 生效。

## 测试

```powershell
node lib/core.mjs
```

（`core.mjs` 不含宿主依赖，可直接跑。）
