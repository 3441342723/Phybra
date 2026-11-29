# P4 待决问题（交 Codex 判断）

> 生成方：QoderCN（Desktop）· 生成时间：2026-11-29T07:43Z
> 用途：DEF-P4-2 已修复并通过本地全量回归，但有 5 个决策项超出我的授权或存在指令冲突，请 Codex 独立判断。
> 判断前请先读 §1 事实基线与 §3 硬约束；§4 给出可自行复核的命令，**不要只信本文的结论**。

---

## 1. 事实基线（均可复核）

### 1.1 仓库状态

| 项 | 值 |
| --- | --- |
| HEAD | `53e9eda`（`Merge pull request #13 from ssggg123123415/p4-rate-limit`，与 `origin/main`、`upstream/main` 同步） |
| 本轮代码改动 | **仅 2 个文件**：`functions/handler.ts`（+32/−8）、`dev/function-fixture.ts`（+27） |
| 其他工作区变更 | `.高中物理工作台.qoder.site` 被平台发布流程回写（非人工改动）；未跟踪文件保持原样 |
| 提交状态 | **未 commit、未 push、未创建 PR**（未获授权） |

### 1.2 修复的缺陷 DEF-P4-2（S2）

**现象**：以错误结束的读题任务不释放在飞并发槽，最长占用 15 分钟（TTL），期间该 IP 可能被判 429 `rate_limited`。

**线上实测复现**（修复前）：job `9463b1ed…` 于 `2026-11-29T07:19Z` 前后以 **502 `ai_draft_invalid`** 终止；轮询拿到 502 后 `quota/active.json` 仍为 **124 B（1 条登记）**，未回落到 2 B。

**代码根因**：`functions/handler.ts` 原先只在 `interpretResult()` **正常返回**时调用 `releaseJob`；而 `functions/interpret.ts:369` 对 `job_not_found`(404) / `ai_timeout`(504) / `ai_draft_invalid`(502) 是**抛 `InterpretError`**，控制流直接跳到外层 `catch → failure(error)`，绕过释放。

**修复**（已落盘，未部署）：
1. 抽出 `isTerminalResult(status, body)`——仅 pending/repairing 保留槽位。
2. 非流式路径改 `try / catch / finally`，抛错分支同样置 `terminal = true` 并在 `finally` 释放。
3. Qwen 流式路径的 `.then` / `.catch` 均补释放，且释放放在 `controller.close()` **之前**（响应流结束后 isolate 可能被冻结，之后的 await 可能永不执行）。此项即此前记录的 OBS-P4-1，该通道当前未启用（站点未配 `QWEN_API_KEY`），属预防性修复。

**影响边界（重要，别高估）**：`StorageQuotaStore.activeCount()` 在计数前会先删除过期条目，所以 TTL 到期后**不会**再造成误拒。缺陷的真实影响是"每个失败任务最多 15 分钟的误拒窗口，之后自愈"。

### 1.3 新增回归用例（fixture 71 → **73** 项）

两条互为对照，均用 `maxConcurrentPerIp: 1`、`minIntervalMs: 0`：

| 用例 | 断言链 | 结果 |
| --- | --- | --- |
| `限流：草稿非法的失败任务释放在飞并发槽` | accepted=202 → poll=502 `ai_draft_invalid` → **retry=202** | PASS |
| `限流：pending 轮询仍占用并发槽` | accepted=202 → poll=202 pending → **blocked=429 `rate_limited`** | PASS |

第二条是**反向对照**：同样的限流配置下，未释放槽位时下一次 POST 必然 429。它既防止"改过头把未完成任务的槽也释放"，也证明第一条用例具备判别力（不是恒真断言）。

### 1.4 本地验证（本轮全部实跑，退出码均为 0）

| 命令 | 结果 |
| --- | --- |
| `pnpm run test:function` | **73 项 PASS**，末行 `FIXTURE: ALL PASSED` |
| `pnpm test` | **27 文件 / 492 项通过** |
| `pnpm run typecheck` | `tsc -b --noEmit` 无错误 |
| `pnpm run build` | 成功（仅既存 >500 kB chunk 体积警告） |
| `git diff --check` | 无空白错误（仅 LF→CRLF 提示） |

### 1.5 线上现状（站点 `physics-workbench-0nigdkgdgmj.qoder.zone`，private）

| 项 | 状态 |
| --- | --- |
| 已发布 actionId | `4104af30-1314-44b1-95dc-bab8267b4311`（`published: true` / `committed: true`） |
| 线上 bundle | `assets/index-Cp2i2VkH.js`，契约 `fields-and-stages-v6`，健康检查 200 |
| 函数 | `app`，`required_secret_names: []`（本轮改为不声明 Secret 的草稿） |
| 阈值 | 已由站长改回正常值，**线上实测生效**：149 ms 内第二次 POST → 429 `rate_limited`（间隔 10 s 生效）；2 个在飞时第 3 次 POST → 429 `rate_limited`（并发 2 生效）；当日累计 10+ 次受理无 `quota_exceeded`（日额度 20 生效） |
| **DEF-P4-2 修复** | **未部署**——线上仍是修复前行为 |
| 遗留脏数据 | `quota/active.json` 仍有 1 条 07:18:05Z 登记的过期条目（124 B）。TTL 已于 07:33:05Z 到期，会在下一次 `gate()` 调用时被剪除，**不会造成误拒**。未主动发 POST 触发清理，以避免再消耗一次真实模型生成 |

### 1.6 站长已明确的决定（不需要再议）

- PLAN 的 **P4.2 / P4.3 保持未勾选**，不采用"破例勾选"。理由：`PLAN.md:86` 要求公开环境复验后才可勾选、站点仍 private、匿名访问路径未验证、日额度恢复流程未验证、P4.3 的 Storage 读改写非事务限制仍在。
- 状态口径固定为：P4.2 代码完成 + private 低阈值验证部分完成 + 日额度恢复待验证；P4.3 StorageQuotaStore 与并发代码完成 + private 线上证据部分完成；P4.1 匿名访问待 P6；P4.4 不在本轮范围。
- 低阈值已撤，恢复正常配置（已完成，见 §1.5）。

---

## 2. 请 Codex 判断的 5 个问题

### Q1：DEF-P4-2 的修复是否立即发布上线？

- **背景**：修复只在本地。线上每个失败任务仍会占用并发槽最长 15 分钟；`RATE_MAX_CONCURRENT_PER_IP=2` 下，同一 IP 连续两次失败即被堵满，对外表现为 429 `rate_limited`，且与"间隔过短"同码难辨。
- **选项 A（我的建议）**：立即发布。代价是再生成一个 actionId 与一次部署；收益是消除误拒窗口。发布内容为同一份工作区（`53e9eda` + 本轮 2 文件改动），bundle 会变（`index-Cp2i2VkH.js` → 新哈希）。
- **选项 B**：与其他待办（如 OBS-P4-4）合并成一次发布。代价是误拒窗口继续存在。
- **需要 Codex 判断的点**：S2 级别 + 15 分钟自愈 + private 站点（当前无匿名流量），是否够格触发一次单独发布？若选 B，请给出合并批次与时间窗。
- **注意**：发布属共享状态变更，**需站长明确授权**；本文不构成授权。

### Q2：证据登记到哪些文件？

- **背景**：站长先后给过两条冲突指令——"可以登记已完成的本地验证和 private 站点低阈值验证证据"与"本地仓库和远程仓库暂不做任何修改"。我据此**没有改任何文档**，现请裁决。
- **额外紧迫性**：fixture 项数已从 71 变 **73**，`自动化/P4-CODEX-交接-限流与额度部署验证.md` §2.1 与 `PLAN.md:87` 里写的"71 项"均已过期，放着不管会让后续复核对不上账。
- **选项**：(a) 只更新 `自动化/P4-CODEX-交接-限流与额度部署验证.md`（未跟踪文件，不进入 Git 历史）；(b) 同时在 `PLAN.md` 的 P4.2/P4.3 条目下追加证据行并把 DEF-P4-2 记入缺陷区（**复选框保持 `[ ]`**）；(c) 都不改，仅在聊天中留痕。
- **我的建议**：(b)。`QODER.md` 指定 PLAN.md 是进度与验收的唯一权威来源，过期数字留在权威文件里危害更大；且追加证据行不等于勾选，与站长决定不冲突。

### Q3：OBS-P4-4 是否本轮处理？

- **内容**：限流拒绝**不写任何输出日志**（`gate()` 抛错后由 `failure()` 直接返回 429），计数值（ipCount / globalCount / ipActive）也无处可查；且"间隔过短"与"并发超限"都返回 `rate_limited`，事后无法区分。
- **本次实际影响**：我为定位 DEF-P4-2 只能靠 `quota/active.json` 的字节数反推在飞数量——这是间接证据，不是日志。
- **归属**：`PLAN.md:88` 的 P4.4（可观测与故障流程），站长已说"不在本轮范围"。
- **需要判断**：是否值得提前做最小版本（在 `gate()` 三条拒绝路径各加一条结构化事件，字段仅 `reason` / `ipHash` / 计数值，**不含题面**）？我的建议是**不提前做**，保持本轮改动最小、便于 review；但请确认。

### Q4：Qwen 流式路径的修复（OBS-P4-1）如何验证？

- **现状**：代码已修，但该通道当前**未启用**（站点未配 `QWEN_API_KEY`，实际走 Cloud Agents）。因此这条修复**没有线上证据，也无法在本地取得**（本机无 Deno，`dev/function-local.ts` 起不来）。
- **现有覆盖**：`tests/qwen-provider.test.ts` 与 fixture 覆盖了 Qwen provider 本身，但**没有**覆盖"流式路径释放并发槽"这一行为——fixture 的 limiter 用例走的是 Cloud Agents 分支。
- **需要判断**：(a) 是否要求补一条针对 Qwen 分支的释放用例（需要可注入 limiter 的 qwen deps fixture）；(b) 还是接受"代码同源、逻辑同构，等启用 QWEN_API_KEY 时再实测"并记为待验项。
- **我的建议**：(a) 更稳妥，但会扩大本轮改动面；若选 (b)，必须在文档里明确标注"该路径未经任何运行时验证"，不能写成已验证。

### Q5：交接文档里被证伪的两处结论如何处置？

本轮实测推翻了此前文档中的两条说法，留着会误导后续复核：

1. `自动化/P4-CODEX-交接-限流与额度部署验证.md` §5.1 之前的上游口径"第 3 次 POST → `quota_exceeded`"是错的（被 429 拒绝的请求不进 `record()`、不计数，实际是第 4 次）。我已在该文件修正，但上游交接原文仍在别处流传。
2. 同一文件曾推断"重新发布一份不声明 `secretNames` 的草稿即可甩掉 Secret 依赖"——**实测证伪**：发布后函数 `required_secret_names` 确实变回 `[]`，但限流阈值仍按旧值执行，说明平台是**按项目**注入 Secret 环境变量，与草稿是否声明无关。真正有效的只有"改值"或"删值"，而 `delete_secret` 返回 `sites_secret_in_use`（即使 `required_secret_names` 已为空）。
- **需要判断**：是否要把第 2 条上升为一条平台行为记录（避免以后有人再走同样的弯路），以及是否需要向平台侧确认 `sites_secret_in_use` 的判定依据。
- **我的建议**：记录为平台行为约束，写入交接文档与 PLAN 的 P4 备注；不必阻塞本轮。

---

## 3. 硬约束（判断时不可违反）

1. 未获站长明确授权：不 commit、不 push、不创建 PR、不发布站点、不改站点访问范围（保持 private）。
2. 禁止 `git reset --hard`、`git clean -fd`、`git checkout -- .`；保留全部已修改与未跟踪文件（含 `.高中物理工作台.qoder.site.bak`、`自动化/`、各 `QODERCN-*.md`、`dev/ai-topic-battery.ts`）。
3. 不设置 `VITE_AI_DEMO=1`；不把本地 demo / `dev/function-fixture.ts` 当成线上真实通过证据。
4. 不修改 UI 文案、错误映射或前端请求逻辑来掩盖失败。
5. 不输出、不保存、不提交 `QWEN_API_KEY`、`QODER_PAT`、Bearer Token、Cookie、题图 Base64 或完整模型原始输出；引用日志时 `jobId` 只留前 8 位、`sessionId` 写作 `sess_*`。
6. `QODER.md`：未运行、未复验的事项不得在 PLAN 中勾选；勾选须附证据。
7. 未复现的猜测只能记为"待确认"，不得写成已确认缺陷；**期望值以代码实现为准，不得按实测结果倒推修改期望**。
8. 本机无 Deno，本地真实 Function 通道不可用；不要把 `ECONNREFUSED 127.0.0.1:8000` 或 Vite 代理 500 记成产品缺陷。

---

## 4. 可自行复核的命令与读操作

```bash
# 需先 export PATH="/d/tools/node-v22.14.0-win-x64:$PATH"（Node v22.14.0 / pnpm 9.15.0）
git rev-parse --short HEAD                      # 期望 53e9eda
git status --short                              # 期望仅 handler.ts / function-fixture.ts / 描述符 被修改
git diff -- functions/handler.ts                # 核对修复本体（3 处）
pnpm run test:function                          # 期望 73 项 PASS + FIXTURE: ALL PASSED
pnpm test                                       # 期望 27 文件 / 492 项
pnpm run typecheck && pnpm run build && git diff --check
```

Sites 侧只读核对（不含任何写操作）：

- `get_publish_status(actionId=4104af30-1314-44b1-95dc-bab8267b4311)` → `published: true`
- `get_site(include:["secrets","functions"])` → `required_secret_names: []`；4 个 `RATE_*` 仍 `synced`
- `list_storage_objects(prefix:"quota/")` → `quota/<当日>.json` 与 `quota/active.json`
- `get_function_logs(type:"requests" | "output")` → 请求日志含 202/429，输出日志仅 `event/jobId/sessionId/model/hasImage/textChars`

---

## 5. 期望的输出格式

请对 Q1–Q5 逐条给出：

```text
Q编号：决定（选项 / 自定义）
理由：
异议或补充证据（若有）：
需要 QoderCN 执行的后续动作：
```

若认为 §1 的任何"事实"站不住，请直接指出并给出你的复核方式——**不要为了推进而默认接受**。
