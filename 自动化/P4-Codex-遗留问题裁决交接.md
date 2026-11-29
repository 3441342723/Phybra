# P4 遗留问题裁决交接（Codex → QoderCN）

> 生成时间：2026-11-29
> 用途：仅供本地 QoderCN 继续工作，不上传远程仓库。
> 本文件记录 Codex 对 `P4-遗留问题待办-交Codex.md` 中 T1–T12 的独立复核与处理决定。

## 一、独立复核基线

当前工作区已核对：

- HEAD：`53e9eda`，本地 `main` 与 `origin/main` 同步。
- 未提交修改：`functions/handler.ts`、`dev/function-fixture.ts`、`PLAN.md`。
- 未跟踪测试：`tests/qwen-stream-release.test.ts`。
- 既有 `.高中物理工作台.qoder.site`、备份文件、`QODER-*`、`docs/P3-*`、`自动化/` 必须保留。
- Qwen 流式释放测试：4 项通过。
- `pnpm run test:function`：退出码 0，`FIXTURE: ALL PASSED`。
- `pnpm test`：28 个测试文件、496 项通过。
- `pnpm run typecheck`：通过。
- `pnpm run build`：通过，仅有既有 chunk 体积警告。
- `git diff --check`：通过，仅有 `.qoder.site` 换行提示。

线上发布状态、Site Settings 实际值和线上日志，Codex 当前没有独立 Site 写入/读取能力；交接文件中的线上内容不得被扩大解释为 Codex 本轮独立复核。

## 二、T1–T12 处理决定

### T1：严格引用导致整题拒绝

**决定：需要站长做产品决策，当前不改代码。**

候选方案：

1. 保持整体拒绝：数据完整性最强，但用户失败率较高。
2. 只剔除无效溯源项并加 warning：成功率更高，但会丢失部分依据。
3. 严格拒绝后自动修正一次：保留校验强度，但增加延迟和模型调用成本。

现有严格引用 fixture 继续保持通过。未得到产品决策前，不改变 `strictReferences` 语义。

### T2：`mu_k = mu_s` 归一化与提示词冲突

**决定：需要站长做产品决策，当前不改代码。**

候选方案：

1. 保留归一化，并在提示词中明确这是近似。
2. 取消归一化，让 `mu_k` 保持 `null` 并列入 unknown。

方案 1 更容易直接求解，但物理假设更强；方案 2 更符合未知量不猜默认值，但会要求用户补充数据。未得到决定前，不修改 `draft-schema.ts` 或提示词。

### T3：DEF-P4-2 错误终止路径的线上证据

**决定：暂不处理，保留为线上验证缺口。**

本地失败释放用例已通过，但不能把本地 fixture 当作线上证据。只有线上自然出现 502/504 终止时，才核对 `quota/active.json` 是否释放自身槽位。不得为了制造失败而额外消耗模型额度。

### T4：Qwen 流式路径运行时验证

**决定：本地处理完成，线上 Qwen 验证待后续启用。**

`tests/qwen-stream-release.test.ts` 已覆盖成功、抛错、pending 和释放先于 `controller.close()` 四项行为，4 项测试通过。站点未启用 Qwen 时，不得写成“线上 Qwen 已验证”。

### T5：限流拒绝无日志且 `rate_limited` 二义

**决定：本轮不处理，归入 P4.4。**

不在本轮给 `gate()` 增加拒绝日志，不扩大当前发布范围。后续可设计脱敏的 `reason`、计数和 IP 哈希字段。

### T6：无法从外部确认线上阈值

**决定：本轮不处理，归入 P4.4。**

当前先使用受控行为验证阈值。后续若增加诊断，只允许记录配置数值，不得记录 Secret 原文、题面、图片或凭据。

### T7：全局并发上限未线上验证

**决定：暂不处理。**

本地 fixture 已覆盖。线上需要多个跨 IP 在飞任务，成本高，留到公开或专门测试窗口。

### T8：UTC 日额度重置未验证

**决定：暂不处理，等待跨 UTC 日窗口。**

跨日时检查新 `quota/<day>.json`、新计数从零开始、旧日期文件保留。不得按代码推断写成“线上已验证”。

### T9：匿名/公开访问路径未验证

**决定：留到 P6。**

站点保持 private。`sites_gateway_login_required` 是平台登录拦截，不是产品缺陷，也不应记成 429 或 500。

### T10：StorageQuotaStore 非事务读改写

**决定：暂不处理，留给数据库版 P4.3。**

当前 Storage 持久化、TTL 和并发逻辑保留。事务性计数需要 Site database 能力和迁移，不在本轮通过改代码掩盖。

### T11：Secret 无法通过工具删除

**决定：暂不处理，属于站长运维操作。**

不继续用新的草稿或 `secretNames` 绕过平台。需要改值或删值时，由站长在 Site Settings 操作，随后用实际请求验证是否生效。

### T12：低优先与待确认项

**决定：分项保留。**

- OBS-1：需要更多物理题型和正常桌面视口证据，暂不改求解规则。
- 本机无 Deno：环境限制，不是产品缺陷。
- 窄视口浮窗不渲染：需要人工确认后再决定是否进入 P5 BUG。
- 未提交改动：保留，等待站长授权后再决定是否提交。

## 三、QoderCN 后续顺序

### 当前可继续做的本地工作

1. 保留当前 `handler.ts`、fixture、PLAN 和 Qwen 测试改动。
2. 若需要整理证据，只更新交接文档和 `PLAN.md` 的说明文字；P4.1–P4.4 复选框保持 `[ ]`。
3. 运行完整检查：
   - `pnpm run test:function`
   - `pnpm test`
   - `pnpm run typecheck`
   - `pnpm run build`
   - `git diff --check`
4. 不修改 UI 文案、错误映射、前端请求逻辑或访问范围。

### 等待站长明确授权后才能做的工作

站长必须明确授权，例如：

```text
允许发布 DEF-P4-2 修复
```

获得授权后才可以：

1. 为当前工作区创建新的发布 action；
2. 发布到同一 private 站点；
3. 复核健康检查、契约头、bundle 和 Function operation；
4. 做线上错误终止槽位释放验证；
5. 根据真实线上证据决定是否继续更新 PLAN；
6. commit、push 或创建 PR。

旧发布 action 不得被当作本次未提交修复已经上线的证据。

## 四、硬约束

- 禁止 `git reset --hard`、`git clean -fd`、`git checkout -- .`。
- 不得删除或覆盖用户已有本地修改和未跟踪文件。
- 不设置 `VITE_AI_DEMO=1`。
- 不把本地 fixture 当作线上真实证据。
- 不读取、输出、保存或提交 `QWEN_API_KEY`、`QODER_PAT`、Bearer Token、Cookie、Secret 值、题图 Base64 或完整模型原始输出。
- 未经站长明确授权，不 commit、push、创建 PR、发布站点或改变站点访问范围。
- 未实际运行或复验的事项不得在 PLAN 中勾选。
- 本文件仅作本地交接，不上传远程仓库。
