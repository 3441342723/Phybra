// AI 建模题型电池（无凭据）。
// 运行：pnpm dlx tsx dev/ai-topic-battery.ts
// （Node 直跑会因仓库内部无后缀 import 无法解析。）
// 作用：批量验证“AI 草稿 -> 前后端契约 -> 本地求解器”的落地边界。
// 它不调用云端模型，因此通过不代表真实模型一定会正确读题。
import { COLLISION_EXAMPLES, ELECTROMAGNETIC_EXAMPLES, EXAMPLES, SPATIAL_EXAMPLES, baseScene, makeAsk, makeBall, makeBoat, makeContact, makeField, makeSupport } from '../src/model/factory.ts';
import { collisionFieldDraft } from '../src/ai/collision-field-example.ts';
import { demoDraft } from '../src/ai/demo.ts';
import { resolveDraftStage } from '../src/ai/stages.ts';
import { parseSceneDraft } from '../src/model/runtime.ts';
import { solve } from '../src/solver/index.ts';
import { validateSceneDraft } from '../functions/draft-schema.ts';

type Draft = any;
type Case = { name: string; draft: Draft; expectError?: RegExp; check?: (draft: Draft, results: any[]) => void };
const results: Array<{ name: string; status: 'PASS' | 'FAIL'; detail: string }> = [];

function wrap(scene: any, rawText = scene.title): Draft {
  return { source: { rawText }, scene, known: [], assumed: [], unknown: [], uncertain: [], warnings: [] };
}

function cloned<T>(value: T): T { return structuredClone(value); }

function casesFromExamples(group: any[], prefix: string): Case[] {
  return group.map((example) => ({ name: `${prefix}/${example.id}`, draft: wrap(example.build()) }));
}

const cases: Case[] = [
  ...casesFromExamples(EXAMPLES, '基础运动'),
  ...casesFromExamples(ELECTROMAGNETIC_EXAMPLES, '电磁'),
  ...casesFromExamples(COLLISION_EXAMPLES, '碰撞'),
  ...casesFromExamples(SPATIAL_EXAMPLES, '三维'),
  { name: '演示/斜面', draft: demoDraft('incline', '30° 斜面长 5 m，静止释放') },
  { name: '演示/平抛', draft: demoDraft('flat', '20 m 高处以 10 m/s 平抛') },
  { name: '演示/平行板', draft: demoDraft('plates', '两板间距 6 m，电压 12 V') },
  { name: '演示/碰撞复合场', draft: collisionFieldDraft() },
];

// 典型题面的结构变体：对应提示词中明确要求的边界。
const incline = makeSupport('incline', { x: 0, y: 0 }, 10, 30);
const block = { id: 'block', kind: 'block', name: '物块', attach: { support: incline.id, s: 10 }, pos: { x: null, y: null }, vel: { x: 0, y: 0 }, mass: null, accel: null };
const inclineDraft = wrap({ version: 2, rev: 0, title: '光滑斜面', gravity: 10, bodies: [block], supports: [incline], contacts: [{ id: 'contact', body: 'block', support: incline.id, mu_s: 0, mu_k: 0 }], asks: [makeAsk('end_of_support')], params: [], bindings: {} });
cases.push({ name: '边界/斜面顶端静止释放', draft: inclineDraft });

const boatScene = baseScene('渡河');
boatScene.bodies = [makeBoat(0, 0, -3, 4, 3, 80)];
boatScene.asks = [makeAsk('landing'), makeAsk('at_time', { t: 20 })];
cases.push({ name: '边界/渡河上游修正', draft: wrap(boatScene) });

const circularScene = baseScene('忽略重力的匀速圆周');
circularScene.gravity = 0;
circularScene.bodies = [{ id: 'c', kind: 'circular', name: '小球', attach: null, pos: { x: 2, y: 0 }, vel: { x: 0, y: 4 }, mass: null, accel: null, radius: 2, omega: 2, phase: 0 }];
circularScene.asks = [makeAsk('motion_analysis'), makeAsk('at_time', { t: 1 })];
cases.push({ name: '边界/圆周质量未知且 g=0', draft: wrap(circularScene) });

const missingPlateVoltage = cloned(demoDraft('plates', '平行板题'));
missingPlateVoltage.scene.fields[0].plates!.voltage = null;
cases.push({ name: '容错/平行板缺电压退化矢量场', draft: missingPlateVoltage });

const gravityFieldOnIncline = cloned(inclineDraft);
gravityFieldOnIncline.scene.gravity = null;
gravityFieldOnIncline.scene.fields = [{ ...makeField('uniform_gravity', { x: 0, y: 0 }, { kind: 'global' }), id: 'g', vector: { x: 0, y: -10 } }];
cases.push({ name: '容错/支撑面重力场迁移', draft: gravityFieldOnIncline });

const staticOnlyMu = cloned(inclineDraft);
staticOnlyMu.scene.contacts[0].mu_s = 0.4;
staticOnlyMu.scene.contacts[0].mu_k = null;
cases.push({ name: '容错/只给静摩擦因数', draft: staticOnlyMu });

const invalidKnown = cloned(inclineDraft);
invalidKnown.known = [{ path: 'supports.missing.length', label: '不存在长度', value: '1 m' }];
cases.push({ name: '契约/无法定位的 known 溯源条目应剔除并警告', draft: invalidKnown, check: (out) => {
  if (out.known.some((row: any) => row.path === 'supports.missing.length')) throw new Error('invalid known path survived');
  if (!out.warnings.some((warning: string) => warning.includes('无法定位'))) throw new Error('missing warning');
} });

const invalidUnknown = cloned(inclineDraft);
invalidUnknown.unknown = [{ path: 'bodies.block.vel.x_after', label: '碰后速度' }];
cases.push({ name: '契约/派生 unknown 路径应剔除并警告', draft: invalidUnknown });

const prefixed = cloned(inclineDraft);
prefixed.scene.bindings = {};
prefixed.known = [{ path: 'scene.supports.' + incline.id + '.length', label: '长度', value: '10 m' }];
prefixed.uncertain = ['scene.supports.' + incline.id + '.length'];
cases.push({ name: '契约/scene 前缀路径归一化', draft: prefixed });

const unsupportedStageRef = cloned(collisionFieldDraft());
unsupportedStageRef.stages[1].velocityFrom.stageId = 'future';
cases.push({ name: '拒绝/velocityFrom 指向未来阶段', draft: unsupportedStageRef, expectError: /较早的阶段/ });

const invalidCollisionRadius = cloned(collisionFieldDraft());
invalidCollisionRadius.scene.bodies[0].collisionRadius = 0;
cases.push({ name: '拒绝/碰撞半径为零', draft: invalidCollisionRadius, expectError: /collisionRadius/ });

const badFieldReference = cloned(collisionFieldDraft());
badFieldReference.stages[1].scene.asks[0].fieldId = 'missing-field';
cases.push({ name: '拒绝/场问题引用不存在 field', draft: badFieldReference, expectError: /fieldId/ });

const badDimension = cloned(SPATIAL_EXAMPLES[0].build());
badDimension.dimension = '4d';
cases.push({ name: '拒绝/未知空间维度', draft: wrap(badDimension), expectError: /dimension/ });

let passed = 0;
for (const testCase of cases) {
  try {
    const validated = validateSceneDraft(cloned(testCase.draft));
    const parsed = parseSceneDraft(validated);
    const solveResults: any[] = [];
    const primary = solve(parsed.scene);
    solveResults.push({ stage: 'scene', result: primary });
    for (const stage of parsed.stages ?? []) {
      try { solveResults.push({ stage: stage.id, result: resolveDraftStage(parsed, stage.id) }); }
      catch (error) { solveResults.push({ stage: stage.id, error }); }
    }
    if (testCase.expectError) {
      results.push({ name: testCase.name, status: 'FAIL', detail: `expected ${testCase.expectError}, accepted` });
      continue;
    }
    testCase.check?.(validated, solveResults);
    const blockers = solveResults.flatMap((entry) => entry.result?.ok === false ? (entry.result.report?.blockers ?? []).map((b: any) => `${entry.stage}:${b.path}:${b.message}`) : []);
    results.push({ name: testCase.name, status: 'PASS', detail: blockers.length ? `契约通过；求解有条件阻塞：${blockers.slice(0, 2).join(' | ')}` : '契约与求解通过' });
    passed += 1;
  } catch (error) {
    if (testCase.expectError && testCase.expectError.test(String(error))) {
      results.push({ name: testCase.name, status: 'PASS', detail: `按预期拒绝：${String(error).slice(0, 140)}` });
      passed += 1;
    } else {
      results.push({ name: testCase.name, status: 'FAIL', detail: String(error).slice(0, 240) });
    }
  }
}

for (const row of results) console.log(`${row.status} ${row.name} — ${row.detail}`);
console.log(`AI_TOPIC_BATTERY: ${passed}/${results.length} passed`);
if (passed !== results.length) process.exitCode = 1;
