# P3 F1–F4 修复复查任务（交给 Qoder）

## 任务目的

请对当前仓库中 P3 真实 AI 读题链路的 F1–F4 修复做独立复查，重点确认是否仍有回归、边界遗漏或新的物理/契约问题。

本文件只用于检测和记录问题。未经用户明确授权，不要提交、推送、创建 PR、发布站点或大范围改动产品代码。

## 必读文件和顺序

在仓库根目录依次阅读：

1. QODER.md
2. PLAN.md
3. P3-HANDOFF.md
4. docs/P3-QODERCN-真实读题服务测试结果.md
5. 本文件

PLAN.md 是项目计划依据；报告中的历史线上证据不能改写成当前线上证据。

## 安全和工作区要求

开始前必须执行：

~~~powershell
git status --short
git rev-parse --short HEAD
~~~

必须遵守：

- 保留所有未提交和未跟踪文件；禁止 git reset --hard、git clean -fd、覆盖或删除用户改动。
- 禁止设置 VITE_AI_DEMO=1，禁止把本地 demo 或 fixture 当作真实 AI 服务通过证据。
- 不要修改 UI 文案、错误映射或请求逻辑来掩盖失败。
- 不要输出、保存或提交 QWEN_API_KEY、QODER_PAT、Bearer Token、Cookie、题图 Base64 或完整模型原始输出。
- 若要修复发现的 bug，先在报告中记录原始复现，再等待用户授权；本任务默认只检测。
- 本地缺少 Deno、未登录 Qoder Sites 或缺少 Secret 时，只记录为环境阻塞，不得声称线上通过。

## 第一阶段：本地自动检查

先执行并保留退出码和摘要：

~~~powershell
git diff --check
pnpm test
pnpm run typecheck
pnpm run build
pnpm run test:function
~~~

F1–F4 定向回归：

~~~powershell
pnpm exec vitest run tests/fields.test.ts tests/spatial.test.ts tests/incline.test.ts tests/ai-scene-contract.test.ts tests/f4-custom.test.ts tests/ai-repair.test.ts
~~~

预期基线（允许测试文件数因后续合法增量变化，但不能少于当前结果）：

- pnpm test：当前 27 个测试文件、486 项通过。
- pnpm run typecheck：退出码 0。
- pnpm run build：成功；主包体积警告可记录，但不能当作功能通过或失败。
- pnpm run test:function：最后出现 FIXTURE: ALL PASSED。
- git diff --check：无空白错误；Windows 换行符提示不算失败。

## 第二阶段：F1–F4 专项复查

### F1：纯重力运动不应被质量为空阻塞

检查文件：

- src/solver/fields.ts
- src/solver/spatial.ts
- functions/scene-prompt.ts
- tests/fields.test.ts
- tests/spatial.test.ts

至少复查以下情形：

1. 二维全局竖直重力场，自由落体或平抛，mass: null，不含电磁作用。
   - 预期：可以求运动学量；例如 h=45 m、g=10 m/s² 得 t=3 s、|v|=30 m/s。
   - 预期：不出现 bodies.*.mass / 请填写有限数值 阻塞。
2. 三维纯重力场，mass: null。
   - 预期：可以求位置、速度和加速度；能量/功结果应明确提示需要质量，不能伪造焦耳值。
3. 带电、电场、磁场、碰撞或其他质量相关问题，mass: null。
   - 预期：仍然要求真实质量，不能偷偷填 1 kg 或其他默认值。
4. 检查 AI 草稿的 unknown：纯重力且所求量与质量无关时可以不列质量；所求能量/功、碰撞或带电轨迹依赖质量时必须列出真实路径。

### F2：只问摩擦状态不应被支撑面长度阻塞

检查文件：

- src/model/validate.ts
- src/solver/incline.ts
- tests/incline.test.ts

复查：

1. 斜面 angleDeg=30°、给出 mu_s、询问 friction_state、length=null。
   - 预期：可以判断静摩擦自锁或滑动。
   - 预期：不出现 supports.*.length / 缺少支撑面长度。
   - 预期：不能使用几何示意默认长度推导端点结果。
2. 询问到达端点时间、端点速度、运动过程或能量，length=null。
   - 预期：仍然阻塞并明确要求支撑面长度。
3. 检查混合 asks（friction_state 加端点/时间问题）。
   - 预期：按真正需要长度的查询阻塞，不因包含一个摩擦判断就整体放行。

### F3：field_entry/field_exit 不应重复产生矛盾 custom

检查文件：

- functions/scene-prompt.ts
- src/solver/index.ts
- tests/ai-scene-contract.test.ts

复查：

1. 电场/磁场题询问进入或离开场区时的时间、位置、位移、速度、速率或方向。
   - 预期：AI 优先生成 field_entry/field_exit。
   - 预期：结构化结果包含可用字段。
2. 若模型仍额外生成等价 custom：
   - 预期：结果区说明该问题已由场区进出场结果覆盖，并指向对应字段。
   - 不得继续显示“没有对应的专用求解”这种与同屏数值矛盾的提示。
3. 对真正没有专用求解的问题：
   - 预期：仍保留 custom.question 和 warnings，不能被宽泛正则误删或伪造答案。

### F4：不支持弹簧题必须保留、明确拒绝且量纲正确

检查文件：

- src/model/validate.ts
- src/model/types.ts
- src/model/units.ts
- functions/draft-schema.ts
- functions/scene-prompt.ts
- tests/f4-custom.test.ts

复查：

1. custom-only 弹簧题：水平光滑面、gravity=0、k=100 N/m、询问周期和最大压缩量。
   - 预期：不因无关的 g>0 或支撑面长度产生额外阻塞。
   - 预期：参数单位为 stiffness，显示/换算单位为 N/m。
   - 预期：原问题保留为 custom，warnings 明确当前没有弹簧求解器。
   - 预期：不得输出伪造的周期、压缩量或普通斜面/直线运动答案。
2. 普通非 custom-only 的非圆周物块场景仍应拒绝 gravity=0；不能因为 F4 放宽而改变正常模型约束。
3. 检查 stiffness 只表示量纲，不得被误解为已支持弹簧动力学。

## 第三阶段：草稿引用契约复查

检查服务端 functions/interpret.ts 是否调用：

~~~text
validateSceneDraft(candidate, { strictReferences: true })
~~~

使用受控 fixture 或单元测试复查：

- 不存在的 known、assumed、unknown 路径 → ai_draft_invalid。
- 路径形式的不存在 uncertain → ai_draft_invalid。
- 自然语言不确定说明 → 保留为 warning，不应误判为路径。
- asks.<kind> 只有场景中确实存在对应 ask 时才可接受。
- 非法草稿不能进入 AI 面板预览、应用或覆盖当前场景。

## 第四阶段：真实用户界面（条件允许时）

只有具备已登录 Qoder Sites 会话和合法服务端 Secret 时执行；否则记录阻塞原因并停止线上结论。

线上地址：

~~~text
https://physics-workbench-0nigdkgdgmj.qoder.zone/
~~~

健康检查：

~~~text
https://physics-workbench-0nigdkgdgmj.qoder.zone/functions/v1/app?name=Physics
~~~

线上复查至少使用以下题面，每次只提交一道：

~~~text
一个小球从距地面45 m高处由静止释放，取g=10 m/s²，忽略空气阻力，求落地时间和落地瞬间的速度。
~~~

~~~text
质量为2 kg的物块放在倾角30°的斜面上，静摩擦因数μs=0.7，只判断物块是否会滑动，取g=10 m/s²。
~~~

~~~text
质量为0.02 kg、带正电荷q=1×10^-4 C的小球，以4 m/s的水平速度进入宽度为0.8 m的匀强电场区域。电场方向竖直向上，场强E=1000 N/C，取g=10 m/s²，求出场时间、竖直位移和出场速度。
~~~

~~~text
一个轻质弹簧连接两个物块，劲度系数k=100 N/m，求系统振动周期和最大压缩量。
~~~

线上必须区分：

- HTTP、网关、登录、Secret 阻塞；
- 上游 AI 超时或拥塞；
- 草稿契约错误；
- 本地确定性求解器 blocker；
- 真正的物理答案错误。

不要把 sites_gateway_login_required、缺 Deno 或 ECONNREFUSED 记录为产品 F1–F4 缺陷。

## 缺陷判定和报告格式

发现问题时必须记录：

~~~text
编号：F1/F2/F3/F4 或新编号
严重级别：S1/S2/S3
环境：本地 / Qoder Sites，浏览器和版本
前置状态：git HEAD、工作区是否有改动
最小输入：完整题面或场景 JSON（不得含 Secret/题图 Base64）
复现步骤：逐步写明操作
预期：
实际：
证据：命令、HTTP 状态/错误码、截图路径或测试名称
是否覆盖原场景：是/否
建议：最小修复方向
~~~

没有复现的猜测只能记为“待确认”，不能写成已确认 bug。对每一项给出 PASS、FAIL 或 BLOCKED，并说明原因。

## 报告输出

不要覆盖历史报告。将本轮结果追加到：

~~~text
docs/P3-QODERCN-真实读题服务测试结果.md
~~~

新增标题建议：

~~~text
### F1–F4 独立复查（YYYY-MM-DD）
~~~

报告末尾必须包含：

- 自动测试命令和完整通过数；
- 每个 F1–F4 的 PASS、FAIL 或 BLOCKED；
- 线上与本地结果的明确区分；
- 未解决问题、严重级别和下一步；
- Secret、Token、题图 Base64 安全检查结果。

## 完成标准

只有以下信息齐全，才能报告“本轮检测完成”：

1. 本地自动检查结果完整；
2. F1–F4 每项都有定向复查结果；
3. 严格草稿路径契约有正、反例结果；
4. 若执行线上测试，明确记录登录、Secret 和网关状态；
5. 所有 FAIL 都有最小复现和证据；
6. 所有 BLOCKED 都写明外部阻塞原因；
7. 没有泄露任何凭据、题图 Base64 或模型原始输出。
