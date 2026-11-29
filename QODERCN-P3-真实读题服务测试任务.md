# P3：QoderCN 执行真实 AI 读题服务测试任务

## 目标

诊断并解决：

```text
读题服务暂不可用（HTTP 500），手动搭建与计算不受影响
```

使用真实的“服务端读题”用户界面完成 P3 AI 建模测试。

## 必须遵守

1. 不得设置 `VITE_AI_DEMO=1`，不得切换本地演示模式来掩盖问题。
2. 不得修改 AI 面板文案、错误映射或前端请求逻辑来伪造成功。
3. 保留现有本地修改，先执行 `git status --short`，禁止重置、覆盖或删除用户改动。
4. 不要把 `QWEN_API_KEY`、`QODER_PAT`、Bearer Token 或其他 Secret 写入代码、日志、报告或 Git。
5. 未经用户明确要求，不要提交、推送或创建 PR。

## 已知根因线索

本地 Vite 配置把：

```text
/functions/v1/app/* -> http://127.0.0.1:8000
```

当前已观察到：

```text
[vite] http proxy error: /functions/v1/app/interpret
Error: connect ECONNREFUSED 127.0.0.1:8000
```

这表示本地 Function 没有启动，不能通过改变界面为演示模式来解决。

## 执行步骤

### 1. 检查环境

在仓库根目录执行：

```powershell
git status --short
git rev-parse --short HEAD
git diff --check
deno --version
Get-Content vite.config.ts
Get-Content dev/function-local.ts
```

### 2. 启动真实本地 Function

如果 Deno 已安装，终端一启动：

```powershell
deno run --allow-net=127.0.0.1:8000 dev/function-local.ts
```

另一个终端启动前端：

```powershell
pnpm dev -- --host 127.0.0.1
```

健康检查：

```powershell
Invoke-WebRequest -Uri "http://127.0.0.1:8000/functions/v1/app?name=Physics" -Method Get
```

预期返回：

```json
{"ok":true,"message":"Hello, Physics!"}
```

如果 Deno 未安装：

- 不得改用 `VITE_AI_DEMO=1`；
- 不得把本地契约 fixture 当成真实读题服务；
- 记录为“本地后端运行环境缺失”；
- 转到线上站点做真实用户界面验证。

### 3. 验证本地真实用户界面

打开：

```text
http://127.0.0.1:5173/
```

确认面板显示“服务端读题”，而不是“本地演示模式”。

提交：

```text
一个小球从距地面45 m高处由静止释放，取g=10 m/s²，忽略空气阻力，求落地时间和落地瞬间的速度。
```

检查：

- Network 是否请求 `/functions/v1/app/interpret`；
- POST 是否返回 `202 + jobId` 或合法草稿；
- GET 轮询是否返回最终草稿；
- 是否仍出现 `ECONNREFUSED`、`service_not_configured` 或 HTTP 500；
- 草稿是否可以审阅、应用、求解和撤销；
- 错误时原场景是否保持不变。

### 4. 验证线上用户界面

线上地址：

```text
https://physics-workbench-0nigdkgdgmj.qoder.zone/
```

健康检查：

```text
https://physics-workbench-0nigdkgdgmj.qoder.zone/functions/v1/app?name=Physics
```

如果看到 `sites_gateway_login_required`，说明浏览器没有登录 Qoder Sites。不要把登录拦截误报成产品 500，应在已登录浏览器会话中重新打开。

线上需要确认：

- 站点使用正常“服务端读题”界面；
- Qoder Sites Function 已配置 `QWEN_API_KEY` 或 `QODER_PAT`；
- Secret 只在平台服务端读取；
- POST/GET 任务链路能返回真实 `SceneDraft`；
- 报告中不能出现 Secret 值。

### 5. 逐题回归

每次只提交一道：

#### 基础运动

```text
一个小球从20 m高处以10 m/s的水平速度抛出，取g=10 m/s²，忽略空气阻力，求落地时间、水平射程和落地速度。
```

#### 斜面摩擦

```text
质量为2 kg的物块放在倾角30°的斜面上，静摩擦因数μs=0.7，动摩擦因数μk=0.2，取g=10 m/s²，判断物块是否会滑动。
```

#### 电荷和电场

```text
质量为0.02 kg、带正电荷q=1×10^-4 C的小球，以4 m/s的水平速度进入宽度为0.8 m的匀强电场区域。电场方向竖直向上，场强E=1000 N/C，取g=10 m/s²，求出场时间、竖直位移和出场速度。
```

#### 电荷反号

```text
将上一题中的电荷改为q=-1×10^-4 C，其他条件不变，重新求小球出场时的竖直位移和速度方向。
```

#### 碰撞

```text
质量为0.1 kg的小球A以10 m/s向右运动，撞上质量为0.2 kg且静止的小球B，发生完全弹性正碰，求碰撞后两个小球的速度。
```

#### 不支持领域

```text
一个轻质弹簧连接两个物块，劲度系数k=100 N/m，求系统振动周期和最大压缩量。
```

预期：保留原问题并提示当前模型不支持，不得伪造成普通力学场景。

### 6. 记录结果

创建或更新：

```text
docs/P3-QODERCN-真实读题服务测试结果.md
```

每道题记录：

- 题面；
- HTTP 状态、错误码和生成耗时；
- 是否返回合法 `SceneDraft`；
- `known/assumed/unknown/uncertain/warnings` 是否完整；
- 电荷、场、碰撞和阶段是否保留；
- 应用后求解结果；
- 是否出现错误默认值、路径或单位；
- 取消、失败和超时是否保留原场景；
- 严重级别和复现步骤。

## 完成标准

只有满足以下条件才报告测试完成：

1. Function 健康检查成功；
2. 正常服务端界面成功完成至少一题文字题；
3. 成功完成至少一题电荷/电场题；
4. 成功完成至少一题碰撞或阶段题；
5. 不支持题能明确拒绝；
6. 错误、取消和超时不会覆盖原场景；
7. 报告不包含任何 Secret、Token、题图 Base64 或完整模型原始输出；
8. 明确区分本地契约测试与真实云端模型测试。

如果 Deno、Qoder Sites 登录状态或平台 Secret 缺失，只报告实际阻塞原因，不得声称真实 AI 读题已经通过。
