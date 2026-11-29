# P4 遗留问题待办清单（QoderCN → Codex）

> 生成时间：2026-11-29T08:20Z · 生成方：QoderCN（Desktop）
> 用途：本地交接，不上传远程仓库。列出截至本时刻**所有未关闭**的问题，含证据、影响、建议方向与验收标准。
> 阅读顺序建议：先看 §0 基线与 §1 处理顺序，再按需查 §2 各条目。已关闭项见 §4，**不要重复处理**。

---

## 0. 基线（判断前请自行复核）

| 项 | 值 |
| --- | --- |
| HEAD | `53e9eda`（与 `origin/main`、`upstream/main` 同步） |
| 未提交改动 | `functions/handler.ts`（DEF-P4-2 修复，+32/−8）、`dev/function-fixture.ts`（+27，2 条回归）、`PLAN.md`（证据登记）、`.高中物理工作台.qoder.site`（平台发布回写） |
| 新增未跟踪 | `tests/qwen-stream-release.test.ts`（4 项）、`自动化/`（3 份交接文档）、`docs/P3-QODERCN-真实读题服务测试结果.md` |
| 本地基线 | fixture **73 项** `FIXTURE: ALL PASSED`；`pnpm test` **28 文件 / 496 项**；typecheck / build / `git diff --check` 均退出码 0 |
| 线上已发布 | action `07ed4738-036c-4717-a41c-efea8194a3ea`，函数 `operation_id` `01a22654-9aa8-7004-9c7b-86a52c2599fa`，`published/committed: true`，站点 `private` |
| 线上 bundle | `index-Cp2i2VkH.js`（**函数-only 改动不会改变该哈希**，判断函数是否更新只能看 `operation_id`） |
| 线上阈值 | `RATE_MIN_INTERVAL_MS=10000`、`RATE_DAILY_PER_IP=20`、`RATE_DAILY_GLOBAL=200`、`RATE_MAX_CONCURRENT_PER_IP=2`（行为已实测确认生效） |
| Storage 状态 | `quota/active.json` = 2 B（`{}`），无遗留脏槽位 |
| PLAN | P4.1–P4.4 **全部 `[ ]`**（按站长决定不勾选；证据已登记在 P4.2/P4.3/P4.4 条目下） |

---

## 1. 建议处理顺序

| 优先级 | 条目 | 类型 | 为什么排这里 |
| --- | --- | --- | --- |
| P1 | **T1** 严格引用整体拒绝导致约 1/10 读题失败 | 需设计决策 | 唯一**用户当下可感知**的失败，且频率不低 |
| P1 | **T6** 无法确认线上实际生效的阈值 | 可观测性 | 今天已因此误判一次；不解决则每次改配置都在盲飞 |
| P2 | **T5** 限流拒绝无日志 + `rate_limited` 二义 | 可观测性 | 与 T6 同源，建议合并成一次改动（属 P4.4） |
| P2 | **T2** `mu_k = mu_s` 与提示词自相矛盾 | 需设计决策 | 影响滑动题数值正确性，虽有 warning 披露 |
| P3 | **T3** DEF-P4-2 错误路径线上验证缺口 | 验证缺口 | 只能等自然出现 502/504，被动 |
| P3 | **T4** Qwen 流式路径零运行时验证 | 验证缺口 | 通道未启用，阻塞在配置 |
| P4 | **T7–T10** 未验证项（全局并发 / UTC 重置 / 匿名路径 / 事务性存储） | 验证缺口·后续阶段 | 分别依赖 P6 公开、跨日、database 能力 |
| P4 | **T11** Secret 无法删除 | 运维约束 | 记录在案即可，暂无解 |
| P5 | **T12** OBS-1 / 环境 / 面板渲染待确认 | 低优先·待确认 | 不产生错误答案 |

---

## 2. 条目明细

### T1 · 严格引用模式把"仅溯源路径无效"的草稿整体拒绝（**需决策**）

- **严重级别**：S2（用户可感知的功能失败）
- **状态**：已复现（线上 1 次），未修
- **证据**：
  - `functions/interpret.ts:184` → `validateSceneDraft(candidate, { strictReferences: true })`
  - `functions/draft-schema.ts:470`（known/assumed）、`:490`（unknown）、`:505`（路径形态 uncertain）→ 三处 `fail('draft 路径不存在：…')`
  - 线上函数日志 `2026-11-29T07:20:27Z`：`{"event":"interpret_failed","jobId":"295955f3…","lastErrorCode":"ai_draft_invalid","lastErrorReason":"reference"}`
  - 频率：当日约 10 次受理中 1 次失败（样本极小，仅作量级参考）
- **现象**：`scene` 内物理量可能完全正确，只要 `known/assumed/unknown/uncertain` 里某个 path 定位不到，整份草稿 502，用户看到"AI 未能返回可用的场景草稿（对象引用有误）"。
- **对比**：兼容模式（不传 `strictReferences`）的旧行为是**剔除该行 + 追加 warning**，草稿仍可用；该行为目前仍保留给本地历史草稿（`draft-schema.ts:468-474`）。
- **取舍**：严格模式的初衷是"不让模型把无法定位的依据伪装成已知量"（此意图正确，`tests/ai-scene-contract.test.ts` 有正反例覆盖）。代价是把**展示性 metadata 的错误**升级成**整题失败**。
- **建议方向（供决策，勿直接实施）**：分级处理——
  - `scene` 本身非法（类型/绑定/引用/字段）→ 维持 502；
  - 仅溯源路径无效 → 剔除该行 + warning（即兼容模式行为），并把被剔除的 path 记进日志便于统计；
  - 或折中：首次严格拒绝后触发一次"修正路径"的 repair（现有 repair 通道已存在，见 `interpret.ts` 的 `repairContent`），repair 仍失败才 502。
- **验收标准**：构造"`scene` 合法 + `known[0].path` 无效"的草稿，服务端返回 200 且 `warnings` 含剔除说明、`known` 不含该行；同时"scene 非法"用例仍返回 502。fixture 与 `tests/ai-scene-contract.test.ts` 同步更新。
- **注意**：改动会影响 §9.7（严格契约 PASS）的结论口径，改完必须同步更新 `docs/P3-QODERCN-真实读题服务测试结果.md`，**不得删除历史证据**。

### T2 · `mu_k = mu_s` 服务端归一化与提示词规则自相矛盾（**需决策**）

- **严重级别**：S3（有 warning 披露，但影响滑动题数值）
- **状态**：已复现（代码 + 线上各 1 次），未修
- **证据**：
  - `functions/scene-prompt.ts:54`：「缺少动摩擦因数**不能**从静摩擦因数直接抄值」
  - `functions/draft-schema.ts:407-410`：`fillMuK()` 照抄并 push warning「题面未给动摩擦因数，已按 mu_k=mu_s 近似（N 处），请核对。」
  - 线上实例：2026-11-29 斜面判断题草稿带该 warning，应用后 `contacts: {mu_s: 0.7, mu_k: 0.7}`
  - `PLAN.md` 记载此为 DEF-047/048 的有意行为
- **影响**：对"只判断是否滑动"无害（判断只用 μs）；但对要求加速度/时间/位移的滑动题，会给出**基于假设 μk** 的数值。用户能看到 warning，但答案区不会重复提示。
- **建议方向**：二选一——(a) 改提示词，明确"服务端会按 mu_k=mu_s 近似并警告"，让模型与后端一致；(b) 取消归一化，把 `mu_k` 列入 `unknown` 并保持 `null`，由求解器按现有 `missing_required` 逻辑要求补值。**倾向 (b)**，因为它与全项目"未知量不猜默认值"的一贯约束一致（`src/solver/spatial.ts:45` 的措辞就是"未知量不能默认为 0"）。
- **验收标准**：只给 μs 的滑动题，草稿中 `mu_k` 为 `null` 且出现在 `unknown`；求解时明确要求补 μk；"只判断滑动"的题仍可解（`friction_state` 不依赖 μk）。

### T3 · DEF-P4-2 错误终止路径缺少线上证据（**验证缺口**）

- **严重级别**：S2 的验证缺口（代码已修已部署）
- **状态**：本地已覆盖，线上未覆盖
- **已线上验证**：并发上限拦截（2 个在飞时第 3 次 POST → 429 `rate_limited`，08:06:25Z）；终稿轮询后 `active.json` 247 B → **2 B `{}`**（08:06:44Z）；释放后新 POST → 202（08:08:02Z）；TTL 过期条目被剪除（985 B → 247 B）；`job_not_found` 404 与 `invalid_job` 400 两条抛错路径在新增 `finally` 后仍返回干净 JSON。
- **未线上验证**：任务以 `ai_draft_invalid`(502) / `ai_timeout`(504) **终止**时释放**其自身**槽位。原因：无法按需让云端模型产出非法草稿（本轮 3 个任务全部 200 终稿）。
- **本地证据**：`dev/function-fixture.ts` → `限流：草稿非法的失败任务释放在飞并发槽`（accepted=202 → poll=502 → retry=202）；`tests/qwen-stream-release.test.ts` → `result() 抛错（ai_draft_invalid 502）也释放并发槽`。
- **关闭方式**：被动等待——一旦线上自然出现 502/504，立刻 `list_storage_objects(prefix:"quota/")` 核对 `active.json` 是否回落；或主动构造（需可控的上游失败注入，当前无此能力）。
- **硬性要求**：**不得把本地 fixture 写成线上证据**（Codex Q1 裁决第 7 条）。

### T4 · Qwen 流式路径的释放修复零运行时验证（**验证缺口**）

- **严重级别**：S3
- **状态**：代码已修（`functions/handler.ts:124-158`，`.then` 于 `:138`、`.catch` 于 `:145` 释放，且置于 `controller.close()` 之前），本地测试已覆盖，**线上/真实通道从未执行**
- **原因**：站点未配置 `QWEN_API_KEY`，`deps.qwen.enabled()` 为 false，实际走 Cloud Agents 非流式路径。
- **本地证据**：`tests/qwen-stream-release.test.ts` 4 项（终稿释放 / 抛错释放 / pending 保留 / **释放先于 close**——用闸门挡住 `releaseJob`，断言 `resp.text()` 在闸门放开前不 settle，事件序 `release → released → closed`）。
- **关闭方式**：启用 `QWEN_API_KEY` 后重跑线上并发闭环（同 T3 的步骤）。启用前**任何文档都不得写成"Qwen 路径已验证"**。

### T5 · 限流拒绝不写日志，且 `rate_limited` 二义（**可观测性，属 P4.4**）

- **严重级别**：S3
- **状态**：已确认，Codex Q3 裁决"本轮不处理"
- **证据**：`functions/rate-limit.ts:281-297` 的 `gate()` 三条拒绝路径（间隔 → 日额度 → 并发）中，间隔与并发都抛 `InterpretError('rate_limited', 429)`，仅日额度抛 `quota_exceeded`；`handler.ts` 的 `failure()` 直接返回 JSON，**全程无 `console` 事件**。函数输出日志里查不到任何拒绝记录，也查不到 `ipCount`/`globalCount`/`ipActive`。
- **实际代价**：定位 DEF-P4-2 时只能靠 `quota/active.json` 的**字节数**（每条登记约 124 B）反推在飞数量。
- **建议方向**：在三条拒绝路径各加一条结构化事件（如 `rate_rejected`），字段仅 `reason`（`interval`/`quota`/`concurrency`）、`ipHash`、相关计数值；**严禁**写入题面、题图、凭据。同时考虑给 `rate_limited` 增加可区分的 `detail`（`failure()` 已支持 `detail` 字段且只输出类名/代码名，符合既有脱敏约束）。
- **验收标准**：三种拒绝各触发一次，输出日志能区分原因且不含题面；`pnpm run test:function` 的 4 条安全断言仍 PASS。

### T6 · 无法从外部确认线上实际生效的阈值（**可观测性，新条目**）

- **严重级别**：S3（建议编号 OBS-P4-5）
- **状态**：已确认，未修
- **证据**：2026-11-29 06:53–06:59Z 期间，0.8 s 内两次 POST 均 202、8 个在飞任务全放行、当日 10+ 次受理无 `quota_exceeded`。这组行为只有在"间隔 < 800 ms 且并发上限 > 8、日额度 20"时才自洽。`get_site(include:["secrets"])` 的 `updated_at` 显示：日额度两项保存于 06:52:00Z/06:52:05Z，间隔与并发两项直到 **07:15:38Z / 07:16:01Z** 才被重新保存——之后行为立刻正常。
- **推断（未确认，不得写成结论）**：06:52 那次疑似把间隔与并发两个值填错或互换。**实际值无法读取也不应读取。**
- **关键点**：空值或缺失都会回落代码默认（10 s / 并发 2）并照样拦截，所以"没保存上"解释不通；只能是保存了非预期值。而**没有任何手段能从外部读出线上生效配置**，填错只能等用户被拒后才发现。
- **建议方向**：函数启动或首次请求时打一条只含**配置数值**的日志（如 `rate_config {minIntervalMs, dailyPerIp, dailyGlobal, maxConcurrentPerIp, maxConcurrentGlobal, activeTtlMs}`）。这些是限流阈值、非凭据，但**不要**连带打印任何 Secret 原文或 ipHash 之外的请求数据。或提供一个仅返回配置的内部诊断查询。
- **验收标准**：改完阈值后，能在函数日志里直接读到生效值，与 Site Settings 填写值一致；日志安全断言仍 PASS。

### T7 · 全局并发上限 `RATE_MAX_CONCURRENT_GLOBAL` 未验证

- **严重级别**：S3（验证缺口）
- **现状**：未声明为 Secret，走代码默认 10（`functions/rate-limit.ts:17`）；`gate()` 中 `globalActive >= maxConcurrentGlobal` 分支从未被触发过。
- **关闭方式**：需要 ≥10 个跨 IP 的在飞任务，private 站点单人验证成本高。可先用 fixture 覆盖（`dev/function-fixture.ts` 已有 `限流：全局并发数达到上限后 gate 拒绝`，属本地证据），线上留待公开后。

### T8 · 日额度跨 UTC 日重置未验证

- **严重级别**：S3（验证缺口，PLAN P4.2 待办项之一）
- **现状**：`quota/<day>.json` 按 `new Date(at).toISOString().slice(0,10)` 分日；跨日后应读新文件、计数从 0 开始。**未实测**。
- **关闭方式**：UTC 零点后发一次 POST，确认 202 且 `list_storage_objects("quota/")` 出现新日期文件、旧文件保留不动。

### T9 · 匿名/公开访问路径未验证（PLAN P4.1，留 P6）

- **严重级别**：按 PLAN 属 P6 门槛
- **现状**：站点 `access_mode: private`，函数 `auth_mode: ""`。所有验证都在**已登录浏览器会话**中完成；未登录访问会拿到 `sites_gateway_login_required`（这是登录拦截，**不是产品缺陷，也不要记成 429/500**）。
- **关闭方式**：P6 公开后，用未登录会话复验限流、`clientIpHash` 对真实匿名 IP 的分桶（`functions/rate-limit.ts:96-101`：`x-forwarded-for` 首段 → `x-real-ip` → `'unknown'`）。**注意风险**：若网关未传这两个头，所有匿名请求会共享 `'unknown'` 这一个桶，日额度会被全体匿名用户共享耗尽——公开前必须验证。

### T10 · `StorageQuotaStore` 读改写非事务

- **严重级别**：S3（已知限制，代码注释已声明）
- **证据**：`functions/rate-limit.ts:115-124` 注释明确"read-modify-write is not transactional, so simultaneous accepts may lose a count"；Storage 异常时静默回退进程内 `MemoryQuotaStore`（`:142-167` 的 `adapterOrNull` / `withQuotaFile` catch 分支）。
- **影响**：高并发下额度可能少计（偏宽松，不会误拒用户）；回退到内存后跨实例不共享，额度形同单实例限制。
- **关闭方式**：PLAN P4.3 已登记的数据库版（`prepare_site` 的 `databaseAccess` + migration，事务性计数），依赖 database 能力开通。

### T11 · 4 个 `RATE_*` Secret 无法通过工具删除（运维约束）

- **严重级别**：S3（运维摩擦，非功能缺陷）
- **证据**：`delete_secret` 返回 `sites_secret_in_use`——即使当时活跃函数的 `required_secret_names` 已是 `[]`；用重新读取的新 `secretRef` + 新 `requestId` 重试同样被拒。**未对平台内部判定原因做任何猜测。**
- **相关已确认约束**（详见交接文件 §13.4）：`prepare_site.secretNames` 只声明名称不能写值；草稿是否声明 `secretNames` 与项目运行时是否存在该环境变量**无关**（实测：发布不声明的草稿后 `required_secret_names` 变回 `[]`，但限流仍按旧值执行）；重发布**不能**清除旧 Secret；`sites_secret_in_use` 无法靠反复准备草稿绕过。
- **额外提醒**：本轮为让依赖元数据准确，发布时**重新声明**了这 4 个名字，因此将来移除会更难。
- **唯一有效路径**：站长在 Site Settings 改值/删值；**改完必须实测确认**（见 T6）。
- **注意**：当前 4 个值是正确的正常阈值，**没有需要立即处理的动作**，此条仅备案。

### T12 · 低优先与待确认项

| 子项 | 严重级别 | 状态 | 说明 |
| --- | --- | --- | --- |
| **OBS-1**：纯重力但含 `field_entry`/`field_exit` 的 2D 场景，`mass: null` 仍被阻塞 | S3 | 待确认（非缺陷） | `src/solver/fields.ts:76` 的 `projectileCompatible` 显式排除进出场 ask。此时 q=0，质量对运动学无关，理论上可放开；当前保守要求质量，**不产生错误答案**，只多一步手填 |
| **本机无 Deno** | 环境 | 长期 | `dev/function-local.ts` 无法启动，`127.0.0.1:8000` 无监听；`pnpm dev` 的 Vite 代理返回 **500 空响应体** + `ECONNREFUSED`，前端显示"读题服务暂不可用（HTTP 500）"。**不是产品缺陷**（`handler.ts` 的 `failure()` 任何分支都不返回 500），不要试图改前端来"修好"它 |
| **窄视口下浮窗不渲染** | 待确认 | 未定位 | 浏览器自动化在窄视口下"对象与代数 / 属性"浮窗未渲染（`label` 与 `.row.selectable` 均为空），导致**手动搭建的逐项点击验证未做成**；点"重置窗口布局"后仍未恢复。不排除是布局缺陷，也可能是自动化视口问题。需在正常桌面视口下人工确认 |
| **未提交改动** | 流程 | 待授权 | 见 §0；未获授权不 commit / push / 建 PR |

---

## 3. 硬约束（处理任何条目时都不可违反）

1. 未获站长明确授权：不 commit、不 push、不创建 PR、不发布站点、不改站点访问范围（保持 `private`）。
2. 禁止 `git reset --hard`、`git clean -fd`、`git checkout -- .`；保留全部已修改与未跟踪文件（含 `.高中物理工作台.qoder.site.bak`、`自动化/`、各 `QODERCN-*.md`、`dev/ai-topic-battery.ts`）。
3. 不设置 `VITE_AI_DEMO=1`；不把本地 demo / `dev/function-fixture.ts` 当成线上真实通过证据。
4. 不修改 UI 文案、错误映射或前端请求逻辑来掩盖失败。
5. 不读取、输出、保存或提交 `QWEN_API_KEY`、`QODER_PAT`、Bearer Token、Cookie、Secret 值、题图 Base64 或完整模型原始输出；引用日志时 `jobId` 只留前 8 位、`sessionId` 写作 `sess_*`。
6. 不在聊天中索取 Secret 值。
7. `QODER.md`：未运行、未复验的事项不得在 PLAN 勾选；勾选须附证据。**PLAN 的 P4.1–P4.4 当前全部为 `[ ]`，任何条目完成后也只登记证据，勾选需满足 PLAN 自身的公开环境复验门槛。**
8. 未复现的猜测只能记为"待确认"；**期望值以代码实现为准，不得按实测结果倒推修改期望**。
9. 不要把 `sites_gateway_login_required`（未登录）、`ECONNREFUSED 127.0.0.1:8000`（无 Deno）记成产品缺陷。
10. 追加文档时**保留历史章节**，不改写既有证据；数字过期时用前向指针，不就地篡改历史实测值。

---

## 4. 已关闭项（勿重复处理）

| 编号 | 内容 | 关闭依据 |
| --- | --- | --- |
| DEF-R1 / R2 / R3 | F3 结果区提示正则覆盖不全（「出场时间」漏判、「离开电场」漏判、「出场后…最高点」误报） | 4 条措辞 + `field_entry`-only 边界 + 结构化答案完整性共 6 项独立用例全通过（见测试报告 §10.1） |
| DEF-R4 | F4 单物块 custom-only 弹簧场景输出无关直线运动答案 | `notice` 含"不支持弹簧动力学"、answers 仅保留 custom、无 `accel`/`end_t`/`end_v`、`steps`/`formulas` 为空（§10.2） |
| F1 / F2 原始缺陷 | 纯重力被质量阻塞、只问摩擦状态被支撑面长度阻塞 | 8 + 6 项定向用例通过（§9.3、§9.4） |
| DEP-1 | 线上构建落后于工作区 | 已发布，线上 bundle `index-Cp2i2VkH.js`，F3/F4 标记齐备 |
| 低阈值未撤 | 验证用低阈值残留在生产 | 已改回 10000/20/200/2 并**线上实测生效**（间隔 149 ms 内拒绝、并发 2 拒绝、当日 10+ 次受理） |
| DEF-P4-2 代码修复 | 错误结束的任务不释放并发槽 | 已修已部署（`handler.ts:70/138/145/163-171`），本地 73 项 fixture + 4 项新测试通过；**线上验证缺口见 T3** |
| 上游交接"第五点" | 称 fixture「草稿路径不可解析时拒绝」在干净 main 失败 | 在 `53e9eda` 上 **不复现**（`dev/function-fixture.ts:220` 断言 502，`FIXTURE: ALL PASSED`）；根因是 `interpret.ts:184` 的严格模式，属更早提交的历史状态 |

---

## 5. 期望的输出格式

对准备处理的每个条目，请给出：

```text
条目编号：
处理决定：修复 / 暂不处理 / 需要更多信息
若修复：改动文件与最小 diff 说明、新增或修改的测试名、验收标准
若需决策：列出选项与各自代价，不要替站长选
复核命令与结果：
是否触碰 §3 硬约束：否 / 是（说明）
```

若认为 §0 基线或 §2 任何一条的证据站不住，请直接指出并给出你的复核方式——**不要为了推进而默认接受**。
