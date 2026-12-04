# Bug Diagnosis Session

**Session UUID:** df8aefae-e88a-4604-89bd-6f3906585b26
**Date:** 2026-12-04 04:20
**Mode:** Fully automatic
**Status:** Fixed

## Problem Description

用户报告「桌面端打不开了」——Ecliptrix 桌面应用启动失败，无法进入界面。

## Evidence Collected

### 1. 打包应用自身的 error.log（决定性证据）

`%APPDATA%\ecliptrix-desktop\logs\error.log`，最近两次失败启动（09:09:55、09:13:19 UTC）：

```
sqlalchemy.exc.OperationalError: (sqlite3.OperationalError) no such column: deleted_at
[SQL: CREATE INDEX ix_video_projects_user_deleted ON video_projects (user_id, deleted_at)]
ERROR:    Application startup failed. Exiting.
[ERROR] [process] service backend exited unexpectedly (code=0)
[ERROR] [process] startup failed: Error: backend exited before becoming healthy — see logs
```

后端启动即崩 → `processManager.waitHealthy` 判定 backend 未健康 → 主进程
`startup failed` → 窗口根本没有创建。`Effects unavailable: fetch failed` 是后端
未起导致的连带噪声，不是独立缺陷。

### 2. 用户真实数据库结构（`PRAGMA table_info`）

`%APPDATA%\ecliptrix-desktop\data\ecliptrix.db`（8.1 MB，最后写入 2026-11-29）：

```
video_projects COLUMNS:
  id, category_id, name, description, cover_url, project_data,
  created_at, updated_at, last_opened_at, user_id
HAS deleted_at: False          <-- 关键
video_projects INDEXES: 不含 ix_video_projects_user_deleted
```

该库产生于「软删除」特性（审计 #13）之前，`video_projects` 表从未有过 `deleted_at` 列。

### 3. 精确复现

用与真实库完全一致的列集构造 legacy 库，重放 `init_db()` 调用顺序：

```
CURRENT order: CRASH OperationalError: no such column: deleted_at
               deleted_at=False  index=False
FIXED order  : OK
               deleted_at=True   index=True
```

### 4. 其余环境项正常（已排除）

- 打包产物完整：`desktop/release/win-unpacked/Ecliptrix.exe`
- 内置 Python 存在：`resources/python/python.exe`
- 鉴权正常：`auth startup decision state=authenticated source=server`
- 崩溃发生在建表/迁移阶段，早于任何业务逻辑

## Root Cause Analysis

**Primary Hypothesis:**
`backend-services/basic-service/app/database.py` 的 `init_db()` 内三步迁移**顺序错误**。

```python
await conn.run_sync(Base.metadata.create_all)            # ① 对已存在的表是 no-op
await conn.run_sync(_claim_ownership_for_local_owner, …) # ② 建「所有」含 user_id 的索引
await conn.run_sync(_add_video_project_deleted_at, …)    # ③ 才补 deleted_at —— 太晚
```

**Why this causes the problem:**

`_claim_ownership_for_local_owner` 为每张表的**每一个**含 `user_id` 的索引调用
`index.create(...)`，其中包含 ORM 里定义的：

```python
Index("ix_video_projects_user_deleted", "user_id", "deleted_at")
```

- `create_all` 不给**已存在**的表补列/补索引（源码注释已说明），所以第 ① 步
  对 legacy 库什么也没做，`deleted_at` 仍不存在；
- 第 ② 步据此执行 `CREATE INDEX ... (user_id, deleted_at)` → SQLite 报
  `no such column: deleted_at`；
- 异常冒泡 → FastAPI lifespan 启动失败 → 进程退出 → 桌面窗口不出现；
- 第 ③ 步 `_add_video_project_deleted_at`（本可修复该列）永远执行不到。

这是**顺序缺陷**，不是缺功能：两个迁移函数各自都正确，只是相对次序反了。
全新安装不受影响（`create_all` 一次建全，第 ③ 步直接 early-return），
只有「软删除之前产生、之后升级」的老库会崩。

**Alternative Possibilities（均已证伪）:**

1. **索引残留** — 索引本就不存在（PRAGMA 已确认），问题是列缺失。
2. **数据库文件损坏** — 文件可正常只读打开，24 张表齐全。
3. **后端依赖缺失** — 栈已进到 SQLAlchemy 执行 DDL 阶段。

## Fix Applied

**Files modified:**

- `backend-services/basic-service/app/database.py`
  - `init_db()`：把 `_add_video_project_deleted_at` 提到
    `_claim_ownership_for_local_owner` **之前**——「列先补齐，索引后重建」。
  - `_claim_ownership_for_local_owner()`：建索引前跳过含不存在列的索引，并
    `columns.add("user_id")` 让刚补的列参与判定。以后再出现「索引引用新列、
    迁移排在后面」，代价是一个索引而不是整个启动。
- `backend-services/basic-service/tests/test_local_owner_claim.py`
  - `_USER_INDEXES` 补上漏登记的 `ix_video_projects_user_deleted`（软删除改动
    引入，属既有陈旧测试）。
  - 新增 `test_legacy_db_without_deleted_at_boots`：删掉索引与 `deleted_at`
    列模拟老库，跑完整 `init_db()`，断言不崩、列与索引都回来、老行仍可读。
- `desktop/release/win-unpacked/resources/backend/app/database.py`
  - 打包产物的后端是**明文文件**（不在 app.asar 内），同步应用同样的三处修复，
    让已安装的应用就地恢复，无需重新打包。

**Changes:**
非破坏性：只新增 `ADD COLUMN` 与 `CREATE INDEX`，不含任何 DROP，
符合「startup 不得出现破坏性 DDL」的硬约束。用户数据全程未被删除；
探测阶段对真实库只做只读 `PRAGMA`。

## Verification

| 检查 | 结果 |
|---|---|
| 复现脚本：CURRENT 顺序 | 修复前 CRASH，修复后 OK（守护生效） |
| `pytest tests/test_local_owner_claim.py` | **6 passed** |
| `pytest tests/test_video_projects_audit_261202.py` | **16 passed** |
| 打包产物 `database.py` 编译 | `py_compile` 通过 |
| 重启打包应用 | 三服务全健康 |
| `GET 127.0.0.1:18321/api/health` | **200** `{"status":"healthy"}` |
| `GET 127.0.0.1:18320/` | **200**，9616 bytes |
| 主进程日志 | `main window created` + `main window shown`（崩溃时根本不会走到这里） |
| 真实库 `PRAGMA` | `deleted_at: True`，`ix_video_projects_user_deleted` 已建 |
| 09:25 之后 `error.log` | 无 `no such column` / `startup failed` |

修复前该库：`deleted_at` 缺失、无该索引。修复后：列与索引均已就位，老数据完好。

## Notes

- 数据库已备份：`%APPDATA%\ecliptrix-desktop\data\ecliptrix.db.bak-before-deleted-at-fix`
- 打包副本已备份：`resources/backend/app/database.py.bak`
- `.env` 里有一条占位符 `DATABASE_URL=your_database_connection_string_here`，
  启动会打一条 warning 后回落到 SQLite。属噪声，非本次根因，未改动。
- **建议**：`desktop/release/` 是构建产物，长期应通过
  `npm run build` 重新打包，而不是保留手改的副本；本次为了让你立刻能打开应用才
  就地修补。
