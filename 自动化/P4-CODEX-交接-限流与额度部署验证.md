# P4 交接（Codex）：限流与额度已合并，卡在部署验证

> 交接范围：**仅本轮 P4 部署验证工作**。P3 的 F1–F4 复核、真实读题回归等历史内容不在本文件范围，见 `docs/P3-QODERCN-真实读题服务测试结果.md`。
> 交接时间：2026-11-29
> 交接方：QoderCN（Desktop）→ 接手方：Codex
> 本文件只用于本地对接，不要求上传远程仓库。

---

## 0. 一句话现状

> **状态更新（2026-11-29 14:10 本地）：已发布并完成线上验证。** 下文 §1–§11 是发布前的交接原文（保留作为过程记录），**实际执行结果见 §12**，接手请优先读 §12。

P4.2 / P4.3 代码**已合并进 main 并通过全部本地验证**；4 个 `RATE_*` Secret 已由站长填值并 `synced`，草稿已发布（`published: true` / `committed: true`），线上 bundle 已切到 `index-Cp2i2VkH.js`。线上限流验证 4 项**全部通过**，且实测次数口径与 §5.1 的修正一致（`quota_exceeded` 出现在第 4 次 POST，不是原交接说的第 3 次）。

**PLAN 的 P4.2 / P4.3 仍未勾选**——不是忘了勾，是 `PLAN.md:86` 自身写明"完成公开环境复验前，保持未勾选"，而站点目前是 `private`；`PLAN.md:85` 的匿名访客路径也明确留到 P6。是否破例勾选需站长决定（见 §12.6）。

---

## 1. 标识信息（照抄使用，勿改动）

| 项 | 值 |
| --- | --- |
| 项目目录 | `D:\physics-workbench-muyansun` |
| 分支 / HEAD | `main` / `53e9eda`（`Merge pull request #13 from ssggg123123415/p4-rate-limit`） |
| 远程同步 | `origin/main` = `upstream/main` = `53e9eda`，**PR #13 已合并**，无需再合并 |
| projectId | `01a1fcc6-3d55-764e-9fbc-862d35791416` |
| siteId | `01a1fcc6-3d58-7dba-9bb2-0d1c3944332d` |
| **本轮 actionId** | `20f44e13-b441-4d3c-bcbd-d9aa4a386531`（草稿已冻结，重试必须复用） |
| 上一次已发布 actionId | `d159d5d1-4750-460d-9445-b179f2eff9e2`（线上现役，勿混用） |
| 站点地址 | `https://physics-workbench-0nigdkgdgmj.qoder.zone/`（`access_mode: private`，本轮**不改**访问范围） |
| 线上现役 bundle | `assets/index-z4p0wKWI.js`（**不含** P4 限流、也不含已提交的 F1–F4 修复） |
| 本地待发布 bundle | `dist/assets/index-Cp2i2VkH.js` |
| 函数 | `app`，runtime `edge`，`database_access: none`，`functionPublicationStatus: published` |
| 当前 Secret 元数据 | `get_site(include:["secrets"])` → `secrets: []`、`required_secret_names: []`（新草稿的名称尚未同步，因为未发布） |

`prepare_site` 实际入参（重试时必须**完全一致**，否则会另建草稿）：

```json
{
  "actionId": "20f44e13-b441-4d3c-bcbd-d9aa4a386531",
  "projectRoot": "D:\\physics-workbench-muyansun",
  "webDirectory": "dist",
  "functionDirectory": "functions",
  "projectId": "01a1fcc6-3d55-764e-9fbc-862d35791416",
  "secretNames": ["RATE_MIN_INTERVAL_MS", "RATE_DAILY_PER_IP", "RATE_DAILY_GLOBAL", "RATE_MAX_CONCURRENT_PER_IP"]
}
```

未传 `spa`、`databaseAccess`、`createNewSite`、`subdomain`、`displayName`——保持现状，别加。

---

## 2. 已完成的工作（可直接引用为证据，不必重跑）

### 2.1 本地验证（在 `53e9eda` 干净 main 上实跑，2026-11-29）

| 命令 | 结果 | 退出码 |
| --- | --- | --- |
| `pnpm run test:function` | **71 项 PASS**，末行 `FIXTURE: ALL PASSED` | 0 |
| `pnpm test` | **27 文件 / 492 项通过** | 0 |
| `pnpm run typecheck` | `tsc -b --noEmit` 无错误 | 0 |
| `pnpm run build` | 成功，产物 `dist/assets/index-Cp2i2VkH.js`；仅 >500 kB chunk 体积警告（**不算功能失败**） | 0 |
| `git diff --check` | 无空白错误，仅 LF→CRLF 提示 | 0 |

与上游交接给的基线（fixture 71 / test 492）**完全一致**。

> 本节数字是 2026-11-29 上午那轮的实测记录，保留不改。**当前基线已变为 fixture 73 项 / 28 文件 496 项**，原因见 §13（DEF-P4-2 修复与新增回归）。

### 2.2 上游交接"第五点"已澄清：**不成立**

上游称 fixture 的"草稿路径不可解析时拒绝"用例在干净 main（`a2d5694`）上失败，怀疑与 Qwen 通道改造有关。实测结论：

- 当前 main `53e9eda` 上 `pnpm run test:function` 输出含 `PASS AI 草稿溯源路径不可解析时拒绝`，**71/71 全通过，不复现**。
- 用例位置 `dev/function-fixture.ts:220`，断言 `pathFlow.draftResp?.status === 502`。
- 根因说明：`functions/interpret.ts:184` 现为 `validateSceneDraft(candidate, { strictReferences: true })`，无法定位的 known/assumed/unknown 路径与路径形态的 uncertain 会抛 `draft 路径不存在` → `InterpretError('ai_draft_invalid', 502, …, diagnostic='reference')`。`a2d5694` 是更早的提交，该失败属于历史状态。
- **无需排查，不要为此改代码。**

### 2.3 部署已推进到"草稿冻结、待填值"

- `prepare_site` 返回 `artifactReady: true`、`preparation.state: ready`、`descriptorStatus: pending`（descriptor 尚未回写，属正常，发布前后用同一 action + 同一入参重试即可从冻结 ZIP 恢复，不会重新打包上传）。
- `get_publish_status(20f44e13-…)` 返回：
  - `canPublish: false`
  - `publishBlockedReason: "sites_secret_not_ready"`
  - `dependenciesReady: false`、`readiness: "draft_checks"`、`published: false`
  - `verificationOperationId: 01a225ce-6ca2-7554-87bf-8332e6cdb3c0`（`state: succeeded`, `committed: false`）
  - `backendOperationId: 01a1fcdd-9acf-7f30-89fc-42a93e8543e8`
  - 4 条 blocker，`kind: secret`、`code: sites_secret_not_ready`、`state: missing`，名称分别为 `RATE_DAILY_GLOBAL`、`RATE_DAILY_PER_IP`、`RATE_MAX_CONCURRENT_PER_IP`、`RATE_MIN_INTERVAL_MS`，每条 `nextAction` 均为"Read get_site with secrets details; enter the missing value through Site Settings, then reuse this action after synchronization."
- **线上未被本次操作改动**：仍是 `index-z4p0wKWI.js`，健康检查 200 `{"ok":true,"message":"Hello, Physics!"}`，`X-Scene-Contract-Revision: fields-and-stages-v6`。

---

## 3. 阻塞点：必须站长本人操作的一步

平台顺序约束是**先填值、后发布**（与原交接设想的"先发布再填值"相反，已实测确认不可行）。

站长需在 **Site Settings → 应用 Secret** 中为下列 4 个名称填值（名称已声明，**值不要贴进聊天、不要写进代码或 Git**）：

```text
RATE_MIN_INTERVAL_MS        = 60000
RATE_DAILY_PER_IP           = 2
RATE_DAILY_GLOBAL           = 5
RATE_MAX_CONCURRENT_PER_IP  = 2
```

工具能力边界（已核实，别重复踩）：

- `prepare_site` 的 `secretNames` 只接受**名称**，schema 明确 "values must not be included"。
- MCP 工具集里只有 `delete_secret`，**没有任何写入 Secret 值的工具**；`get_context.runtime.host.secretValueInput = true` 表示宿主（Desktop）有 Secret 值编辑器，即由站长在 Site Settings 操作。
- `update_site` 只能改 `displayName` 或 `subdomain`，与环境变量无关。
- 不要在聊天里索取值，不要用宿主登录 token 顶替。

`configFromEnv()` 对缺失/非法值一律回落默认（`functions/rate-limit.ts:333-350`），所以**填错或漏填不会让函数起不来**，只会让限流按默认阈值跑（默认：间隔 10 s、单 IP 20 次/日、全局 200 次/日、单 IP 并发 2）。这也意味着"填值是否生效"必须靠实测确认，不能靠假设。

---

## 4. 接手后的执行步骤

### 步骤 A：确认值已同步

```text
get_publish_status(actionId = 20f44e13-b441-4d3c-bcbd-d9aa4a386531)
```

- 期望 `blockers` 为空、`dependenciesReady: true`、`canPublish: true`。
- 若仍 `sites_secret_not_ready`：等待同步后重读同一 action（不要新建 action，不要重新打包）。
- 若返回 `descriptorStatus: pending/failed`：用**同一 actionId + §1 的完全相同入参**重试 `prepare_site`（从冻结 ZIP 恢复）。

### 步骤 B：发布

```text
publish_site(actionId = 20f44e13-b441-4d3c-bcbd-d9aa4a386531)
```

按返回的间隔轮询 `get_publish_status`，直到 `published: true` 且 `committed: true`。超时不等于失败——保留 action，稍后重读状态。

### 步骤 C：发布后核对（三项都要）

1. 健康检查：`GET https://physics-workbench-0nigdkgdgmj.qoder.zone/functions/v1/app?name=Physics` → 200 `{"ok":true,"message":"Hello, Physics!"}`，响应头 `X-Scene-Contract-Revision: fields-and-stages-v6`。
2. bundle 已更新：站点首页引用的 JS 应为 **`index-Cp2i2VkH.js`**，不再是 `index-z4p0wKWI.js`。可在已登录页面里同源 `fetch('/')` 取 HTML 再正则匹配 `assets/index-[A-Za-z0-9_-]+\.js`。
3. `get_site(include:["secrets","functions"])`：`required_secret_names` 应含 4 个 `RATE_*`，`secrets` 不再为空（只看名称与同步状态，**不要读取或输出值**）。

> 顺带效果：本次发布会把已提交的 **F1–F4 修复一并带上线**（线上此前仍是修复前构建），同时解除 `docs/P3-QODERCN-真实读题服务测试结果.md` §9.9 记录的 DEP-1。发布后如需，可按该报告 §9.8 的题面顺手复验 F1（自由落体不再被质量阻塞）与 F2（斜面判断题不再被长度阻塞）。

### 步骤 D：跑 4 项线上验证（详见 §5）

### 步骤 E：读函数日志审计（详见 §6）

### 步骤 F：留证据、更新 PLAN

- 证据写进 `PLAN.md` 对应条目（命令、HTTP 状态码、错误码、日志事件名摘要），**不得写入 Secret 值、题图 Base64、完整模型原始输出**。
- 只有 §5 的 4 项全部拿到线上证据后，才可把 **P4.2 / P4.3** 改为 `[x]`。
- **P4.1 的匿名访客路径验收仍不勾选**：站点是 private，按 `PLAN.md:85` 的注明留到 P6 公开后复验。
- **P4.4 不在本轮范围**，不要顺手勾。
- 提交信息按 `QODER.md` 与任务编号关联（如 `P4.2: 线上低阈值限流复验`）；**提交/推送需站长明确授权**，本交接不预授权。

### 步骤 G：Desktop 收尾（若你在 Desktop 宿主内）

发布验证完成后调用 `show_publish_confirmation(actionId = 20f44e13-…)`，并把返回的 `deliveryMarkdown` 原样单独成行作为唯一交付入口。CLI/Wake 宿主则直接给出已验证的站点地址，不要伪造 Canvas 或预览链接。

---

## 5. 线上验证用例（**次数口径已按实现修正，勿照抄原交接**）

### 5.1 先读这段：原交接的预期与代码实现不一致

原交接写的是"同 IP 连续两次 POST → 第二次 429 rate_limited；同 IP **第 3 次** POST → 429 quota_exceeded"。核对实现后，**在 `RATE_DAILY_PER_IP=2` 下 quota_exceeded 实际出现在第 4 次 POST**，因为被 429 拒绝的请求**不计数**：

- `functions/handler.ts:173` 先 `await deps.limiter?.gate(request)`；
- `gate()`（`functions/rate-limit.ts:281-297`）只做检查、**不计数**，判定顺序为 **最小间隔 → 日额度 → 并发**；
- 只有受理成功后才 `record()`（`handler.ts:178 / 182`），`record()` 里的 `consume()` 才 `count+1` 并写 `lastAt`（`rate-limit.ts:58-72`）；
- `consume()` 被拒时**不写 `lastAt`**，所以 60 s 间隔是从**上一次"受理成功"**起算，不是从上一次 429 起算。

正确的期望序列（`RATE_MIN_INTERVAL_MS=60000`、`RATE_DAILY_PER_IP=2`、`RATE_DAILY_GLOBAL=5`、`RATE_MAX_CONCURRENT_PER_IP=2`）：

| # | 时机 | 题面 | 期望 | 计数后状态 |
| --- | --- | --- | --- | --- |
| POST 1 | t=0 | 新题面 A | **202** + `jobId` | ipCount=1，ipActive=1 |
| POST 2 | t≈0（紧接） | 任意 | **429 `rate_limited`**（间隔不足 60 s） | ipCount 仍 1 |
| POST 3 | ≥ POST1 之后 60 s | **新题面 B**（必须与 A 不同） | **202** + `jobId` | ipCount=2，ipActive≤2 |
| POST 4 | ≥ POST3 之后 60 s | **新题面 C** | **429 `quota_exceeded`** | ipCount 仍 2 |

若实测 POST 3 就返回 `quota_exceeded`，说明计数口径与上表不符（例如 `record()` 被调用了两次，或 Storage 里已有当日残留计数），**这是需要记录的缺陷，不要把期望改成"符合实测"**。

全局额度 5 在单 IP 只能计 2 的情况下不会先触发，本轮不单独验证 `dailyGlobal`。

### 5.2 三个必须避开的坑

1. **指纹续取会跳过计数**：重复提交**完全相同**的题面，服务端可能返回 `resumed: true`（日志事件 `interpret_resumed`），`handler.ts:178/182` 明确 `if (accepted.resumed !== true)` 才 `record()`。所以每次 POST **必须换题面**，否则额度不消耗，验证结果会假绿。`gate()` 对 resumed 请求同样生效，所以间隔/额度拒绝仍会出现。
2. **429 不消耗云端额度**：`gate()` 在 `startInterpret` / `qwen.start` 之前抛错，被拒请求**不会**触发模型调用。整个验证只有 POST 1 和 POST 3 会真实生成，成本可控。
3. **并发槽的释放依赖轮询**：`releaseJob` 只在**非流式**结果分支被调用（`handler.ts:149-153`，条件是该 job 已非 pending）。若 POST 1 受理后从不去 `GET ?job=`，槽位要等 `RATE_ACTIVE_TTL_MS`（默认 15 分钟）TTL 才回收，可能让后续 POST 先撞上 `maxConcurrentPerIp=2` → 也是 **429 `rate_limited`**（不是 `quota_exceeded`）。
   - 建议：POST 1 受理后轮询到终稿（释放槽位），再做 POST 3；或明确记录当时 `ipActive` 情况，避免把并发拒绝误判成额度拒绝。
   - 想单独验证并发上限，可故意受理后不轮询，连发两次（间隔 >60 s），观察第 3 次是否 `rate_limited`；注意 `gate()` 里额度检查在并发检查之前，ipCount 已满时会先返回 `quota_exceeded`。

### 5.3 原交接的 4 项验证与判定标准

| # | 验证项 | 做法 | 通过标准 |
| --- | --- | --- | --- |
| 1 | 同 IP 连续两次 POST | §5.1 的 POST 1 + POST 2 | POST 2 = **429**，响应体 `{"ok":false,"error":"rate_limited"}` |
| 2 | 日额度耗尽 | §5.1 的 POST 3 + POST 4 | POST 4 = **429**，响应体 `{"ok":false,"error":"quota_exceeded"}` |
| 3 | 手动搭建 / 本地计算不受影响 | 在已发布站点里手动加物体、改属性、点"检查并求解"；`GET ?job=` 轮询也属此类 | 全部正常，**不出现 429**；轮询 GET 完全不经过限流器（`handler.ts:172` 注释与实现一致） |
| 4 | 函数日志有计数与拒绝记录、无泄露 | 见 §6 | 有 429 对应的请求记录；日志不含题面原文 / 题图 Base64 / 凭据 / 模型原始输出 |

客户端错误映射参考：`src/ai/client.ts` 把 429 映射为「今日读题额度已用尽：仍可继续手动搭建与计算」，轮询流里的 `rate_limited` 也会按 429 处理。**不要修改这些文案或映射来让验证"通过"。**

### 5.4 请求模板（在已登录的站点页面里同源执行）

```js
// 在 https://physics-workbench-0nigdkgdgmj.qoder.zone/ 的已登录标签页中执行
async () => {
  const body = { text: '在此粘贴一段【本轮未用过】的题面，每次 POST 都要不同' };
  const r = await fetch('/functions/v1/app/interpret', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Scene-Contract-Revision': 'fields-and-stages-v6' },
    body: JSON.stringify(body),
    cache: 'no-store',
  });
  return { status: r.status, body: await r.json().catch(() => null) };
}
```

- 必须在**已登录**页面里发（站点 private，直接 curl 会拿到 `sites_gateway_login_required`，那是登录拦截，**不是产品 429，也不要记成缺陷**）。
- 所有 POST 来自同一浏览器即同一 IP，满足"同 IP"前提。
- 记录每次的 `status` 与 `error` 字段原文，作为 PLAN 证据。
- Storage 侧可交叉验证持久化确实生效：`list_storage_objects(prefix: "quota/")` 应能看到 `quota/<UTC日期>.json` 与 `quota/active.json`（对应 `functions/rate-limit.ts:111-112`）。**只列路径，不要下载或输出内容**。

### 5.5 验证后的恢复

- 删除这 4 个 `RATE_*` Secret 值（`delete_secret` 需站长授权，或在 Site Settings 操作）后重新部署；或
- 等次日 **UTC 零点**自然重置（`quota/<day>.json` 按天结算，`day` 取 `new Date(at).toISOString().slice(0,10)`）。
- 低阈值只是验证用，**不要长期留在生产**：`RATE_DAILY_PER_IP=2` 会让正常用户当天第 3 次读题就被拒。

---

## 6. 日志审计要点

用 `get_function_logs`：

- `type: "requests"`：看 POST `/app/interpret` 的 `status_code`（应有 202 与 429）、`execution_time_ms`；GET `/app/interpret` 轮询应为 202→200。窗口最长 24 h，翻页要复用返回的 `start`/`end` 与 `next_page_token`。
- `type: "output"`：确认事件流 `interpret_start` → `interpret_accepted` → `interpret_done`（`sessionId: sess_*`、`model: fast`、`hasImage`、`textChars`）。

已知的安全基线（此前多轮实测，发布后需再确认一次）：

- 输出日志**只记录题面字符数 `textChars`，不记录题面原文**；无题图 Base64；无模型原始输出；无 Secret / Token / Bearer 值。
- `functions/handler.ts` 的 `failure()` 兜底只输出**类名/错误码**（`detail: name[:code]`），不含消息、URL、凭据；该函数任何分支都**不返回 500**。
- 上游 session 标题已改为固定字符串 `'物理读题建模'`（`functions/interpret.ts:335`），不再把题面写进云端 metadata。
- `pnpm run test:function` 含 4 条安全断言：`日志不含题图 base64`、`日志不含凭据字段`、`日志不含模型原始输出`、`日志保留安全诊断字段`。

---

## 7. 本轮新发现（**未修复，仅记录**；改动需站长授权）

### OBS-P4-1：Qwen 流式分支不释放在飞并发槽（S3，当前不触发）

- 位置：`functions/handler.ts:119-147`（`if (deps.qwen?.enabled())` 分支）。
- 现象：该分支在 `deps.qwen!.result(job).then(...)` / `.catch(...)` 里只 `controller.close()`，**没有调用 `deps.limiter?.releaseJob(job)`**；而非流式分支在 `handler.ts:149-153` 有调用。
- 影响：一旦站点配置 `QWEN_API_KEY` 走 Qwen 通道，轮询到终稿也不会释放并发槽，只能等 `RATE_ACTIVE_TTL_MS`（默认 15 分钟）TTL 回收；在 `RATE_MAX_CONCURRENT_PER_IP=2` 下用户很快会被 429 `rate_limited` 误伤。
- 当前是否触发：**否**。站点未配置 `QWEN_API_KEY`（`secrets: []`），实际走 Cloud Agents 非流式路径，`releaseJob` 正常工作。
- 建议最小修复方向：在 Qwen 分支的 `.then` / `.catch` 里，对"已非 pending"的结果同样调用 `await deps.limiter?.releaseJob(job)`。
- **本轮不要顺手改**：先记录，等站长授权。

### OBS-P4-2：原交接的验证次数口径与实现不一致（文档缺陷，已在 §5.1 修正）

见 §5.1。属交接文档问题，非代码缺陷；本文件已给出与实现一致的正确序列。

### OBS-P4-3：`StorageQuotaStore` 读改写非事务（**上游已知，非新发现**）

`functions/rate-limit.ts:115-124` 注释已声明：并发受理可能少计；Storage 不可用时自动回退进程内计数，读题不中断。数据库版（`prepare_site` 的 `databaseAccess` + migration，事务性计数）是 `PLAN.md:87` 已登记的后续项。本轮**不处理**。

---

## 8. 禁止事项（照抄上游约束，已核实有效）

- 禁止 `git reset --hard`、`git clean -fd`、`git checkout -- .`；保留全部已修改与未跟踪文件（含 `.高中物理工作台.qoder.site.bak`、`自动化/`、`QODER-NEXT-WORK.md`、各 `QODERCN-*.md`）。
- 未经站长明确授权：不 commit、不 push、不创建 PR、不发布站点、不改访问范围（保持 private）。
- 不设置 `VITE_AI_DEMO=1`；不把本地 demo / `dev/function-fixture.ts` 当成线上真实通过证据。
- 不修改 UI 文案、错误映射或前端请求逻辑来掩盖失败。
- 不输出、不保存、不提交 `QWEN_API_KEY`、`QODER_PAT`、Bearer Token、Cookie、题图 Base64 或完整模型原始输出；报告里 `jobId` 只留前 8 位、`sessionId` 写成 `sess_*`。
- 未跑通的事项不得在 PLAN 里勾选。
- 不要把 `sites_gateway_login_required`、缺 Deno、`ECONNREFUSED 127.0.0.1:8000` 记成产品缺陷（前者是未登录，后两者是本地环境）。

---

## 9. 关键代码位置速查

| 关注点 | 位置 |
| --- | --- |
| 默认阈值 | `functions/rate-limit.ts:12-19`（间隔 10 s / 单 IP 20 / 全局 200 / 单 IP 并发 2 / 全局并发 10 / TTL 900 s） |
| env 解析与回落 | `functions/rate-limit.ts:333-350`（`Deno.env.get`，非法值回落默认） |
| `gate()` 判定顺序 | `functions/rate-limit.ts:281-297`（间隔 → 日额度 → 并发；**不计数**） |
| `record()` 计数 + 登记在飞 | `functions/rate-limit.ts:299-308` |
| `consume()` 写 `lastAt` 的时机 | `functions/rate-limit.ts:58-72`（仅受理时写） |
| IP 取值与哈希 | `functions/rate-limit.ts:96-101`（`x-forwarded-for` 首段 → `x-real-ip` → `'unknown'`，SHA-256 前 8 字节 hex） |
| Storage 路径 | `functions/rate-limit.ts:111-112`（`quota/<day>.json`、`quota/active.json`） |
| `StorageQuotaStore` + 内存兜底 | `functions/rate-limit.ts:126-264`（设计注释见 `:115-124`） |
| handler 接线 | `functions/handler.ts:40-44`（`new RateLimiter(new StorageQuotaStore(), configFromEnv())`） |
| gate / record / resumed 口径 | `functions/handler.ts:170-183` |
| 并发槽释放 | `functions/handler.ts:149-153`（**仅非流式分支**，见 OBS-P4-1） |
| 429 → 用户文案 | `src/ai/client.ts` `mappedError`（`status === 429` → 「今日读题额度已用尽…」） |
| fixture 安全断言 | `dev/function-fixture.ts`（71 项；`:220` 为严格路径 502 用例） |
| PLAN 条目 | `PLAN.md:85`（P4.1）、`:86`（P4.2）、`:87`（P4.3）、`:88`（P4.4） |
| 勾选规矩 | `QODER.md`「执行中」「会话结束」两节 |

---

## 10. 环境信息（接手时省时间）

- OS：Windows 10.0.26200，x64；shell 为 Git Bash（POSIX 语法，用 `/dev/null` 不用 `NUL`）。
- Node/pnpm **不在默认 PATH**，每条命令前先：
  ```bash
  export PATH="/d/tools/node-v22.14.0-win-x64:$PATH"
  ```
  Node v22.14.0 / pnpm 9.15.0 / vitest 2.1.9 / vite 5.4.11 / TypeScript ~5.6.3。
- **本机没有 Deno**（`deno: command not found`），因此 `dev/function-local.ts` 无法启动，本地 `http://127.0.0.1:8000` 无监听；`pnpm dev` 的 Vite 代理会 `ECONNREFUSED` 并返回 **500 空响应体**，前端显示「读题服务暂不可用（HTTP 500）」。这是环境问题，**不是产品缺陷**，不要试图靠改前端来"修好"它。
- 本地 5173 端口可能被占用，自建 dev server 会落到 5174。
- 浏览器自动化注意：`evaluate_script` 约 15 s 超时，长等待要用外部 `sleep`；React 受控输入必须用原生 value setter + 派发 `input` 事件；`NumericField` 只在 **blur** 提交，需要 `focus()` 后派发 `FocusEvent('focusout', {bubbles:true})`；文件输入用 `DataTransfer`。

---

## 11. 完成标准（全部满足才算本轮交接完成）

1. 4 个 `RATE_*` Secret 已由站长填值并同步，`get_publish_status` 的 `blockers` 为空、`canPublish: true`。
2. `publish_site` 成功且 `published: true` / `committed: true`；线上 bundle 变为 `index-Cp2i2VkH.js`；健康检查 200 且契约头为 `fields-and-stages-v6`。
3. §5.3 的 4 项验证全部拿到线上实测证据（HTTP 状态码 + `error` 字段原文），且次数口径与 §5.1 一致；不一致时按缺陷记录而非改期望。
4. 函数日志审计通过（有计数/拒绝记录，无题面、题图、凭据、模型原始输出）。
5. `PLAN.md` 的 P4.2 / P4.3 勾选并附证据；P4.1 匿名路径与 P4.4 保持未勾选。
6. 低阈值 env 已按 §5.5 恢复，或明确记录仍处低阈值状态及其影响。
7. 全程未 reset / clean / 覆盖用户改动；commit / push / PR 均获站长明确授权后才执行。
8. OBS-P4-1 已作为待办记录在案（是否修复由站长决定）。

---

## 12. 本轮实际执行结果（2026-11-29，已发布已验证）

### 12.1 Secret 同步与发布

| 步骤 | 结果 |
| --- | --- |
| 站长在 Site Settings 填值 | 4 个 Secret 全部 `sync_state: synced`（`RATE_MIN_INTERVAL_MS` / `RATE_DAILY_PER_IP` / `RATE_DAILY_GLOBAL` / `RATE_MAX_CONCURRENT_PER_IP`）。**值未被读取、未出现在任何输出中** |
| `get_publish_status`（填值后） | `blockers: []`、`dependenciesReady: true`、`canPublish: true` |
| `publish_site` | `publishOperationId: 01a225e6-4752-77ab-8ca1-30c832581922` |
| 发布结果 | `published: true`、`operation.state: succeeded`、`committed: true`、`readiness: publication_completed` |
| 函数元数据 | `required_secret_names` = 4 个 `RATE_*`；`functionPublicationStatus: published`；`is_active: true` |
| 访问范围 | 仍为 `private`（**本轮未改**） |
| Desktop 交付 | `show_publish_confirmation` 已调用，`published: true` |

发布后核对（三项全过）：

- 健康检查 `GET /functions/v1/app?name=Physics` → **200** `{"ok":true,"message":"Hello, Physics!"}`，`X-Scene-Contract-Revision: fields-and-stages-v6`
- 线上 bundle → **`assets/index-Cp2i2VkH.js`**（1,661,984 B），与本地构建一致；F3/F4 标记 `场区进出场结果覆盖`、`不支持弹簧动力学`、`stiffness` **全部为 true**（发布前均为 false）
- 顺带上线：已提交的 **F1–F4 修复**，`docs/P3-QODERCN-真实读题服务测试结果.md` §9.9 的 **DEP-1 已解除**

### 12.2 限流验证：4 项全通过

按 §5.1 修正后的口径执行（每次 POST 用**不同题面**以避开指纹续取；间隔从上一次"受理成功"起算）：

| # | 时机 | 实测 | 期望 | 判定 |
| --- | --- | --- | --- | --- |
| POST 1 | t=0，新题面（30 m 自由落体） | **202**，`{"ok":true,"resumed":false,"jobId":"4d80e14d…"}` | 202 | ✅ |
| POST 2 | t≈1.25 s（紧随其后），另一新题面 | **429**，`{"ok":false,"error":"rate_limited"}` | 429 `rate_limited` | ✅ **场景 1 通过** |
| POST 3 | POST1 之后 >60 s，第三个新题面 | **202**，`{"ok":true,"resumed":false,"jobId":"1dd9d1be…"}` | 202 | ✅（证明间隔恢复生效） |
| POST 4 | POST3 之后 >60 s，第四个新题面 | **429**，`{"ok":false,"error":"quota_exceeded"}` | 429 `quota_exceeded` | ✅ **场景 2 通过** |

**关键确认**：`quota_exceeded` 出现在**第 4 次** POST，与 §5.1 的代码推导一致，**与原交接"第 3 次"的说法不符**。原因是被 429 拒绝的请求不进 `record()`、不计数（`handler.ts:173` gate 不计数，`:178/:182` 才 record）。**这不是缺陷，是原交接文档口径错误**，本文件已修正。

### 12.3 场景 3：手动搭建 / 本地计算不受影响

| 检查 | 实测 |
| --- | --- |
| 额度耗尽后本地求解 | 点"检查并求解"→ 正式结果 · rev 3：`加速度 -2 m/s²（由滑动摩擦产生）`、`速度为零的时刻 3 s`、`速度为零时的位置 9 m`、`到达水平面端点的时间 —（到达端点前停下）`。**无 429，物理结果正确** |
| 轮询 GET 不经过限流器 | 同一 job 连续 **4 次** `GET ?job=` 全部 **200**（返回同一份草稿，title「小球自由下落」）；job3 轮询为 202 pending ×2 → 200 终稿 |
| 客户端 429 映射 | AI 面板（徽标 `服务端读题`）点"生成场景草稿"→ 错误提示 **"今日读题额度已用尽：仍可继续手动搭建与计算"**；面板未卡在"生成中…"；`phy.scene.v2` 与点击前**逐字节一致** |
| 编辑器状态 | 探测结束后场景仍为 rev 3 / 1 个物体，**未被验证过程改动** |
| 代码依据 | `gate()` 只在 POST `/interpret` 分支调用（`handler.ts:173`），GET 轮询、手动编辑、本地求解器均不经过限流路径 |

**未逐项实测的部分（如实记录）**：在画布上放置新物体、修改属性数值这类**手动搭建**操作，因本轮浏览器视口下"对象与代数/属性"浮窗未展开，没有逐点击验证。这两类操作是纯客户端逻辑、不发任何网络请求，代码上不可能被限流影响；已实测的是"本地计算 + 轮询 + 编辑器状态未被破坏"。若要求逐项点击证据，需在更宽的视口下重跑。

### 12.4 场景 4：函数日志审计

**请求日志**（`type: requests`，窗口 05:12:50Z–06:12:50Z）：

```text
06:04:11Z  GET  /app            200   100 ms   ← 健康检查
06:04:48Z  POST /app/interpret  429    59 ms   ← POST 2，rate_limited
06:05:05Z  GET  /app/interpret  200   367 ms   ← 轮询 job1（终稿）
06:05:19Z  GET  /app/interpret  200   177 ms   ← 连续轮询
06:05:19Z  GET  /app/interpret  200   136 ms   ← 连续轮询
06:06:38Z  POST /app/interpret  202   911 ms   ← POST 3 受理
06:09:24Z  POST /app/interpret  429   110 ms   ← POST 4，quota_exceeded
```

**输出日志**（`type: output`）：

```text
06:05:05Z / 06:05:19Z ×2  interpret_done     jobId 4d80e14d…  sessionId sess_*
06:06:37Z                 interpret_start    jobId 1dd9d1be…  model fast  hasImage false  textChars 50
06:06:37Z                 interpret_accepted jobId 1dd9d1be…  sessionId sess_*  model fast
```

安全结论：

- **无题面原文**（只有 `textChars: 50`）、**无题图 Base64**（`hasImage: false`）、**无模型原始输出**、**无 Secret / Token / Bearer / Cookie 值**。
- 全窗口 **零 5xx**；两条 429 均有对应请求记录，`execution_time_ms` 仅 59 / 110 ms（说明在 `gate()` 就被拒，**未触达云端模型，不消耗 AI 额度**）。
- 日志列表本身是**部分/抽样**的：POST 1 的 202、job3 的三次轮询、AI 面板那次 429 未出现在返回结果里（`truncated: false`、`next_page_token` 为空）。引用日志作证据时要说明这一点，别声称"日志完整"。

### 12.5 Storage 持久化已生效

`list_storage_objects(prefix: "quota/")`：

| 路径 | 大小 | 更新时间 | 含义 |
| --- | --- | --- | --- |
| `quota/2026-11-29.json` | 74 B | 06:06:37Z | 当日计数（global + 每 ipHash 的 count/lastAt），对应 `rate-limit.ts:111` |
| `quota/active.json` | 2 B | 06:06:55Z | 内容为 `{}`，即**在飞并发槽已全部释放**（两个 job 都轮询到终稿，`handler.ts:152` 的 `releaseJob` 生效），对应 `rate-limit.ts:112` |

**只列了路径与大小，未下载、未输出文件内容**（内含 ipHash，虽非凭据但无必要外泄）。这两个文件的存在与 `active.json` 归零，是 `StorageQuotaStore` 跨实例持久化与并发槽释放的直接证据。

### 12.6 仍待处理（按优先级）

| # | 事项 | 说明 |
| --- | --- | --- |
| 1 | **PLAN 勾选决策** | `PLAN.md:86` 明确要求"完成公开环境复验前保持未勾选"，站点仍 private；上游交接却说"验证完成、PR 合并后即可关闭"。两者冲突，**需站长裁决**：(a) 保持未勾选，仅把 §12 证据登记进 PLAN；(b) 认为 private 阶段的低阈值复验已足够，破例勾选并注明匿名路径留 P6。**本轮未擅自勾选** |
| 2 | **恢复验证未完成** | PLAN 要求复验"429/额度耗尽/**恢复**"。间隔恢复已实测（POST 3 成功）；**日额度恢复未验证**，需等次日 UTC 零点重置，或删除 4 个 `RATE_*` 值后重新部署 |
| 3 | **低阈值必须撤掉** | 当前线上是 `RATE_DAILY_PER_IP=2`（若站长按建议值填写），正常用户当天第 3 次读题就会被拒。**验证已结束，请尽快改回默认或合理值**（删除 Secret 值即回落 `DEFAULT_RATE_LIMIT`：间隔 10 s / 单 IP 20 / 全局 200 / 单 IP 并发 2） |
| 4 | OBS-P4-1 | Qwen 流式分支不释放并发槽（`handler.ts:119-147`），当前走 Cloud Agents 不触发。修复需授权 |
| 5 | **OBS-P4-4（本轮新增，S3）** | 限流**拒绝事件没有写入输出日志**：`gate()` 抛 `InterpretError` 后由 `failure()` 直接返回 429，全程无 `console` 事件；计数值（ipCount/globalCount/ipActive）也无处可查。可观测性只能靠请求日志的 429 状态码推断，无法区分"间隔拒绝"和"并发拒绝"（两者都是 `rate_limited`）。属 **P4.4 可观测与故障流程** 范围，本轮不改；建议在 `gate()` 的三条拒绝路径各加一条结构化事件（如 `rate_rejected`，字段仅 `reason`/`ipHash`/计数值，**不含题面**） |
| 6 | P4.3 剩余待办 | 数据库版存储（事务性计数）、`maxConcurrentPerIp` 的**线上**验证（本轮只验证了槽位能释放，未故意打满并发上限） |
| 7 | 提交授权 | 本轮**未** commit / push / 创建 PR；`.高中物理工作台.qoder.site` 因发布被平台更新（属正常），`git status` 其余条目与开始时一致，HEAD 仍 `53e9eda` |

### 12.7 §11 完成标准逐条核对

| # | 标准 | 状态 |
| --- | --- | --- |
| 1 | Secret 已填值同步、`canPublish: true` | ✅ 达成 |
| 2 | 发布成功且 bundle 切换、健康检查与契约头正确 | ✅ 达成（`index-Cp2i2VkH.js`、200、`fields-and-stages-v6`） |
| 3 | 4 项验证有线上实测证据、次数口径与 §5.1 一致 | ✅ 达成（§12.2、§12.3；口径一致，原交接文档口径错误已修正） |
| 4 | 日志审计通过 | ✅ 达成（§12.4；附"日志列表为部分抽样"的限定） |
| 5 | PLAN 的 P4.2 / P4.3 勾选并附证据 | ⛔ **未执行**——PLAN 自身要求公开环境复验后才可勾选，需站长裁决（§12.6 第 1 项） |
| 6 | 低阈值已恢复或明确记录 | ⚠️ **仅记录**，尚未恢复（§12.6 第 3 项，需站长操作或次日 UTC 重置） |
| 7 | 未 reset / clean / 覆盖用户改动；未擅自 commit / push / PR | ✅ 达成 |
| 8 | OBS-P4-1 已记录在案 | ✅ 达成（另新增 OBS-P4-4） |

---

## 13. 阈值恢复、DEF-P4-2 修复与平台行为约束（2026-11-29 下午）

本节承接 §12.6 的待办 1/2/3，并记录 Codex 对 Q1–Q5 裁决后已执行的本地工作。§1–§12 保留不改；第 6 项"低阈值已恢复"在此**从 ⚠️ 更新为 ✅**。

### 13.1 低阈值已撤，正常配置线上实测生效

站长在 Site Settings 改回正常值后（`RATE_MIN_INTERVAL_MS=10000`、`RATE_DAILY_PER_IP=20`、`RATE_DAILY_GLOBAL=200`、`RATE_MAX_CONCURRENT_PER_IP=2`），线上实测：

| 验证 | 实测 | 结论 |
| --- | --- | --- |
| 最小间隔 | `07:17:32.202Z` POST → 202；`07:17:32.351Z`（**149 ms 后**）POST → **429 `rate_limited`** | 10 s 间隔生效 |
| 单 IP 并发 | 2 个 job 挂起不轮询（`active.json` = 247 B / 2 条），37.6 s 后（间隔已满足）第 3 次 POST → **429 `rate_limited`** | 并发上限 2 生效 |
| 日额度 | 当日累计受理 10+ 次无 `quota_exceeded`；`quota/2026-11-29.json` 74 B → 76 B（计数进位两位） | 已不再是 2 |
| TTL 清理 | `active.json` 985 B（8 条，06:53–06:59）→ 超 15 分钟后下一次 `gate()` 剪到 247 B（2 条） | 生效 |
| 成功路径释放 | 轮询 `a1d47512…` 得 200 终稿后 `active.json` 247 B → 124 B | 生效 |

**06:53–06:59 那段异常已有更准确的解释（推断，非确认）**：`get_site(include:["secrets"])` 显示 4 个值的最后保存时间分两批——`RATE_DAILY_GLOBAL` 06:52:00Z、`RATE_DAILY_PER_IP` 06:52:05Z、`RATE_MIN_INTERVAL_MS` **07:15:38Z**、`RATE_MAX_CONCURRENT_PER_IP` **07:16:01Z**。也就是说 06:53–06:59 那批探测发生时，间隔与并发两项是 06:52 那次保存的旧内容，直到 07:15–07:16 才被重新保存。观测到的行为（0.8 s 内两次 POST 均 202、8 个在飞任务全放行、当日 10+ 次受理无 `quota_exceeded`）只有在"间隔 < 800 ms 且并发上限 > 8、日额度为 20"时才自洽——**疑似 06:52 那次把间隔与并发两个值填错或互换**。注意：空值或缺失都会回落到代码默认（10 s / 2），同样会拦截，所以"没保存上"解释不通。实际值无法读取也不应读取，此条仅为推断，留作后续填值时的提醒：**改完必须实测确认，不能只看保存成功**。限流器本体全程正常（计数跨 isolate 持久累积、被拒请求 59–110 ms 返回且不触达模型）。

**遗留脏数据（无影响）**：`quota/active.json` 仍有 1 条 07:18:05Z 登记的过期条目（124 B）。TTL 已于 07:33:05Z 到期；`activeCount()` 是**先剪过期再计数**，所以它不会造成误拒，会在下一次 `gate()` 调用时被写掉。未主动发 POST 触发清理，以避免再消耗一次真实模型生成。

### 13.2 DEF-P4-2（S2）：错误结束的任务不释放并发槽 —— 已修，**未部署**

**线上复现（修复前）**：job `9463b1ed…` 以 **502 `ai_draft_invalid`** 终止；客户端拿到 502 后 `quota/active.json` 仍为 **124 B（1 条）**，未回落到 2 B。

**根因**：`functions/handler.ts` 原先只在 `interpretResult()` **正常返回**时调用 `releaseJob`；而 `functions/interpret.ts:369` 对 `job_not_found`(404)、`ai_timeout`(504)、`ai_draft_invalid`(502) 是**抛 `InterpretError`**，控制流跳到外层 `catch → failure(error)`，绕过释放。

**影响边界（勿高估）**：`activeCount()` 先剪过期条目再计数，因此 TTL（15 分钟）到期后不会再误拒。真实影响是"每个失败任务最多 15 分钟的误拒窗口，之后自愈"；`RATE_MAX_CONCURRENT_PER_IP=2` 下同一 IP 连续两次失败即被堵满，且对外与"间隔过短"同为 `rate_limited`（叠加 OBS-P4-4 无日志，事后难辨）。

**修复（3 处，均在 `functions/handler.ts`）**：

1. 抽出 `isTerminalResult(status, body)`——仅 pending/repairing 保留槽位，其余一律释放。
2. 非流式路径改 `try / catch / finally`：抛错分支同样置 `terminal = true`，在 `finally` 中释放。
3. Qwen 流式路径（即 OBS-P4-1）的 `.then` 与 `.catch` 均补释放，且**释放放在 `controller.close()` 之前**——响应流结束后 isolate 可能被冻结，之后的 await 有可能永不执行。

**回归覆盖**：

- `dev/function-fixture.ts` 71 → **73** 项，新增两条互为对照的用例（均 `maxConcurrentPerIp: 1`）：
  - `限流：草稿非法的失败任务释放在飞并发槽`：accepted=202 → poll=502 `ai_draft_invalid` → **retry=202**
  - `限流：pending 轮询仍占用并发槽`：accepted=202 → poll=202 pending → **blocked=429 `rate_limited`**（防止改过头把未完成任务的槽也释放；同时证明上一条具备判别力）
- 新增 `tests/qwen-stream-release.test.ts`（4 项，按 Codex Q4 裁决 (a)），用可注入的 mock Qwen provider + 包装式 limiter：终稿 200 释放 / `result()` 抛错释放 / pending 202 保留 / **释放先于 `controller.close()`**（用闸门挡住 `releaseJob`，断言 `resp.text()` 在闸门放开前不 settle，事件序为 `release → released → closed`）。
- **Qwen 通道仍无任何线上验证**：站点未配 `QWEN_API_KEY`，实际走 Cloud Agents。该路径的修复只有本地测试证据，**待启用后复验**，不得写成线上已验证。

### 13.3 当前本地基线（覆盖 §2.1 的旧数字）

| 命令 | 结果 | 退出码 |
| --- | --- | --- |
| `pnpm run test:function` | **73 项 PASS**，`FIXTURE: ALL PASSED` | 0 |
| `pnpm test` | **28 文件 / 496 项通过** | 0 |
| `pnpm run typecheck` | 无错误 | 0 |
| `pnpm run build` | 成功；前端 bundle 仍为 `index-Cp2i2VkH.js`（本轮只改 `functions/` 与测试，未动前端源码） | 0 |
| `git diff --check` | 无空白错误（仅 `.qoder.site` 的 LF→CRLF 提示） | 0 |

改动文件：`functions/handler.ts`（+32/−8）、`dev/function-fixture.ts`（+27）、新增未跟踪 `tests/qwen-stream-release.test.ts`。**未 commit / push / 建 PR / 发布**，HEAD 仍 `53e9eda`。

### 13.4 平台行为约束（Q5 裁决：记录，不阻塞，不猜测内部判定）

以下为**实测确认**的行为，后续任何人调整限流阈值前必读：

1. `prepare_site.secretNames` **只声明名称**，不能写入 Secret 值（schema 明示 "values must not be included"）；值只能由站长在 Site Settings 填写。MCP 工具集里没有任何写值工具，只有 `delete_secret`。
2. **草稿是否声明 `secretNames`，与项目运行时是否存在该环境变量无关**。实测：发布了一份不声明 `secretNames` 的草稿后，函数 `required_secret_names` 确实变回 `[]`，但限流仍按旧值执行。
3. 因此**重新准备一个不声明 `secretNames` 的草稿，不能可靠地清除旧的项目 Secret**，也不能用来"撤掉低阈值"。
4. `delete_secret` 返回 **`sites_secret_in_use`**，即使当前活跃函数的 `required_secret_names` 已为空；用重新读取的新 `secretRef` + 新 `requestId` 重试同样被拒。**不能通过反复准备草稿绕过。**
5. 真正有效的操作只有：**站长在 Site Settings 修改或删除值**。改值后需实测确认生效（本轮首次保存就出现过"已保存但未生效"的情况）。
6. 平台顺序约束：声明了 Secret 名的草稿在这些值缺失时 `canPublish: false`、`publishBlockedReason: sites_secret_not_ready`，**必须先填值再发布**。

### 13.5 待授权事项（本文不构成授权）

| # | 事项 | 状态 |
| --- | --- | --- |
| 1 | 发布 DEF-P4-2 修复 | ✅ **已完成**（站长授权"Q1授权"，2026-11-29T08:03Z 发布，见 §13.6） |
| 2 | commit / push / PR | 未授权，未执行 |
| 3 | OBS-P4-4（拒绝日志） | Codex 裁决 Q3：本轮不做，留 P4.4 |
| 4 | PLAN 勾选 | Codex 裁决 Q2/发布后规则：**保持 `[ ]`**。证据已按裁决登记进 `PLAN.md` 的 P4.2/P4.3/P4.4 条目与本文件 §13 |
| 5 | 日额度跨 UTC 日重置验证 | 未完成（需次日或删值重部署后复验） |

### 13.6 DEF-P4-2 修复的发布与线上验证（2026-11-29T08:03Z–08:09Z）

**发布**

| 项 | 值 |
| --- | --- |
| 新 actionId | `07ed4738-036c-4717-a41c-efea8194a3ea`（未复用旧 action） |
| publishOperationId | `01a22654-9aa8-7004-9c7b-86a52c2599fa` |
| 结果 | `published: true`、`operation.state: succeeded`、`committed: true`、`readiness: publication_completed` |
| 入参 | `projectRoot` + `webDirectory: dist` + `functionDirectory: functions` + `projectId` + `secretNames`（4 个 `RATE_*`，值已 `synced`）；`canPublish: true`、`blockers: []` 后才发布 |
| 访问范围 | 保持 `private`，未改动 |
| 发布前确认修复在位 | `grep -n isTerminalResult functions/handler.ts` → 命中 `:70`（定义）、`:138`（Qwen 流式）、`:163`（非流式）；`pnpm run build` 重新构建 |

**发布后核对**

- 健康检查 `GET /functions/v1/app?name=Physics` → **200** `{"ok":true,"message":"Hello, Physics!"}`，`X-Scene-Contract-Revision: fields-and-stages-v6`
- 函数 `app`：`operation_id` = **`01a22654-9aa8-7004-9c7b-86a52c2599fa`**（= 本次 publishOperationId，证明新函数版本已生效）、`is_active: true`、`required_secret_names` 恢复为 4 个 `RATE_*`、4 个 Secret 均 `synced`
- 前端 bundle 仍是 `index-Cp2i2VkH.js`（**符合预期**：本轮只改 `functions/` 与测试，前端源码未动，所以哈希不变）。因此**不能用 bundle 判断函数是否更新**，必须看函数 `operation_id`

**线上并发槽验证（完整闭环）**

| 时刻(UTC) | 动作 | 结果 |
| --- | --- | --- |
| 08:05:23 | POST 新题面 A（不轮询） | **202**，jobId `1006d7af…`，槽位 1 |
| 08:05:54 | POST 新题面 B（不轮询，间隔 31 s） | **202**，jobId `a21ff13e…`，槽位 2 |
| 08:06:25 | POST 新题面 C（间隔 32 s，已满足 10 s） | **429 `rate_limited`** → 间隔已满足，故必为**并发上限**拒绝 ✅ |
| 08:06:44 | 轮询 A、B | 两者均 **200 + 终稿**（`hasScene: true`） |
| 08:06:44 | `list_storage_objects("quota/")` | `active.json` = **2 B（`{}`）**，两个槽位均已释放；同时 07:18 那条过期残留也被剪除 ✅ |
| 08:08:02 | POST 新题面 D | **202**（通道恢复）✅ |
| 08:08:42 | 轮询 D | **200 + 终稿** |
| 08:09 | GET `?job=` 64 个 0 | **404 `job_not_found`**（抛错路径返回干净 JSON） |
| 08:09 | GET `?job=not-a-valid-id` | **400 `invalid_job`**（同上） |

**线上验证的边界（务必如实引用，不得夸大）**

- 已在线上验证：并发上限拦截、终稿轮询后槽位释放（`active.json` 回到 `{}`）、释放后通道恢复、TTL 过期条目被剪除、两条**抛错路径**（`job_not_found` 404 / `invalid_job` 400）在新增 `finally` 之后仍返回干净 JSON。
- **未在线上验证**：DEF-P4-2 的核心场景——"任务以 `ai_draft_invalid` / `ai_timeout` **终止**时释放其自身槽位"。原因是无法按需让云端模型产出非法草稿：本轮 3 个任务（A、B、D）全部返回 200 终稿。当日 07:19Z 那次 502 是模型自发产物（约 1/8 概率），不可复现控制。
- 该场景目前**只有本地测试证据**：fixture `限流：草稿非法的失败任务释放在飞并发槽`（accepted=202 → poll=502 → retry=202）与 `tests/qwen-stream-release.test.ts` 的抛错释放用例。按 Codex 规则，**不得把本地 fixture 写成线上证据**；如需线上闭环，只能等一次自然出现的 502/504 后立刻核对 `active.json` 是否回落。
- 未继续追加探测的原因：当日单 IP 额度 20 次已用约 10 次，为保留站长自测余量而停止（每次探测都是一次真实模型生成）。

---

## 14. Codex 裁决接收与事实更正（2026-11-29T08:30Z）

已读 `自动化/P4-Codex-遗留问题裁决交接.md`。裁决要点：**T1–T12 本轮一律不改代码**；T1（严格引用整体拒绝）与 T2（`mu_k = mu_s` 归一化）需站长做产品决策；T3–T12 分别保留为验证缺口或延后到 P4.4 / P6 / 数据库版。本节只做两件事：登记重跑结果，以及更正裁决文件中一处已过期的前提。

### 14.1 按裁决 §三.3 重跑完整检查（全部退出码 0）

| 命令 | 结果 |
| --- | --- |
| `pnpm run test:function` | **73 项 PASS**，`FIXTURE: ALL PASSED` |
| `pnpm test` | **28 文件 / 496 项通过** |
| `pnpm run typecheck` | 无错误 |
| `pnpm run build` | 成功（仅既有 chunk 体积警告） |
| `git diff --check` | 无空白错误（仅 `.qoder.site` 换行提示） |

工作区保持：`functions/handler.ts`、`dev/function-fixture.ts`、`PLAN.md`、`.高中物理工作台.qoder.site` 已修改，`tests/qwen-stream-release.test.ts` 新增未跟踪；HEAD 仍 `53e9eda`；未 commit / push / 建 PR。`PLAN.md` 中 `grep -c "^- \[x\] \*\*P4"` = **0**，P4.1–P4.4 全部仍为 `[ ]`。未修改 UI 文案、错误映射、前端请求逻辑或站点访问范围。

### 14.2 事实更正：DEF-P4-2 修复**已经上线**，不需要重新发布

裁决文件 §三 把"创建新 action → 发布 → 复核健康检查/契约头/bundle/Function operation → 线上槽位验证"列为**等待授权后**才能做的工作，并在末行提示"旧发布 action 不得被当作本次未提交修复已经上线的证据"。

该前提已过期。实际情况：

- 站长在 2026-11-29 明确回复"**Q1授权**"，据此已执行发布。
- 使用的是**新 action** `07ed4738-036c-4717-a41c-efea8194a3ea`（**未**复用旧 action `4104af30…` 或 `d159d5d1…`），`publishOperationId` = `01a22654-9aa8-7004-9c7b-86a52c2599fa`，结果 `published: true` / `committed: true` / `readiness: publication_completed`。
- 发布前已确认修复在位：`grep -n isTerminalResult functions/handler.ts` 命中 `:70`（定义）、`:138`（Qwen 流式 `.then`）、`:145`（Qwen 流式 `.catch`）、`:163`/`:171`（非流式 `try/finally`）；并重新执行 `pnpm run build`。
- 发布后核对：函数 `app` 的 `operation_id` = **`01a22654-9aa8-7004-9c7b-86a52c2599fa`**，与本次 publishOperationId 一致 → 新函数版本确已生效；健康检查 200、`X-Scene-Contract-Revision: fields-and-stages-v6`、`required_secret_names` 为 4 个 `RATE_*` 且全部 `synced`。
- 前端 bundle 仍为 `index-Cp2i2VkH.js`（**符合预期**：本轮只改 `functions/` 与测试，前端源码未动，哈希不变）。**因此不能用 bundle 哈希判断函数是否更新，必须看函数 `operation_id`。**
- 线上并发闭环已于 08:05–08:09Z 实测（详见 §13.6）：2 个在飞 → 第 3 次 POST 429 → 轮询终稿后 `active.json` 回到 2 B `{}` → 第 4 次 POST 202；另有 TTL 剪除与 404/400 抛错路径的验证。

**结论**：裁决文件 §三"等待授权后"清单的第 1–4 项**已完成**，不要重复发布。仍未完成的只有第 4 项里的那一半——"任务以 502/504 终止时释放自身槽位"的线上证据（见 §13.6 与待办 T3），以及第 5–6 项（按真实线上证据更新 PLAN 的措辞已完成，commit/push/PR 仍未授权）。

裁决文件同时声明"Codex 当前没有独立 Site 写入/读取能力，交接文件中的线上内容不得被扩大解释为 Codex 本轮独立复核"——本节尊重该边界：以上线上事实均由 QoderCN 通过 Sites 工具与已登录浏览器会话取得，**Codex 未独立复核**，如需第三方可用 §13.6 表格中的时间戳与 `list_storage_objects` / `get_function_logs` 自行重查。

### 14.3 待站长决策（阻塞后续代码改动的仅这两项）

| 条目 | 选项 | 代价 |
| --- | --- | --- |
| **T1** 严格引用把"仅溯源路径无效"的草稿整体拒成 502（当日约 1/10） | ①保持整体拒绝 ②只剔除无效溯源项 + warning ③严格拒绝后自动修正一次 | ①失败率最高、数据完整性最强；②成功率最高、丢失部分依据标注；③保留校验强度但增加延迟与一次模型调用成本 |
| **T2** `mu_k = mu_s` 服务端归一化与 `scene-prompt.ts:54` 的规则冲突 | ①保留归一化并在提示词中明确这是近似 ②取消归一化，`mu_k` 保持 `null` 并列入 `unknown` | ①更容易直接求解、物理假设更强；②符合"未知量不猜默认值"、但要求用户补数据 |

未获决定前不改 `functions/draft-schema.ts`、`functions/interpret.ts`、`functions/scene-prompt.ts`，`strictReferences` 语义保持不变，现有严格引用 fixture 继续通过。
