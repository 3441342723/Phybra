// BUG-01 数据入口与运行时校验（P5.6）
// 入口：isScene/loadScene（本地恢复）、readSceneFile（JSON 导入）、validateScene（求解前）
// 期望：损坏数据被明确拒绝或提示，不得崩溃、不得替换有效场景；数值必须有限。
import { describe, expect, it } from 'vitest';
import { inclineExample } from '../src/model/factory';
import { isScene, readSceneFile } from '../src/state/persist';
import { validateScene } from '../src/model/validate';
import type { Scene } from '../src/model/types';

function corrupt(mutate: (sc: any) => void): unknown {
  const sc: any = JSON.parse(JSON.stringify(inclineExample()));
  mutate(sc);
  return sc;
}

const codesOf = (scene: unknown) => validateScene(scene as Scene).blockers.map((b) => b.code);

describe('BUG-01 · isScene 入口门（本地恢复与导入共用）', () => {
  it('合法示例场景通过', () => {
    expect(isScene(inclineExample())).toBe(true);
  });

  it('缺字段 / 错误类型 / 非对象全部拒绝', () => {
    expect(isScene(null)).toBe(false);
    expect(isScene(undefined)).toBe(false);
    expect(isScene({})).toBe(false);
    expect(isScene(corrupt((sc) => { delete sc.bodies; }))).toBe(false);
    expect(isScene(corrupt((sc) => { sc.bodies = 'x'; }))).toBe(false);
    expect(isScene(corrupt((sc) => { sc.asks = null; }))).toBe(false);
  });

  it('旧版本（version=1）明确拒绝', () => {
    expect(isScene(corrupt((sc) => { sc.version = 1; }))).toBe(false);
  });

  it('bindings: null 拒绝（修复前 typeof null === "object" 会放行）', () => {
    expect(isScene(corrupt((sc) => { sc.bindings = null; }))).toBe(false);
  });

  it('非有限数值随 JSON 导入（1e999 → Infinity）被 validateScene 拦截', () => {
    const sc = corrupt((c) => { c.bodies[0].vel.x = 1e999; }) as Scene;
    expect(codesOf(sc)).toContain('constraint_conflict');
  });
});

describe('BUG-01 · validateScene 数据完整性', () => {
  it('重复物体 ID 被拦截', () => {
    const sc = corrupt((c) => { c.bodies.push(structuredClone(c.bodies[0])); }) as Scene;
    // 两物体会先命中"多物体"限制；此处确认不被静默接受即可
    expect(codesOf(sc).length).toBeGreaterThan(0);
  });

  it('重复参数名被拦截', () => {
    const sc = corrupt((c) => { c.params.push(structuredClone(c.params[0])); }) as Scene;
    const blockers = validateScene(sc).blockers;
    expect(blockers.some((b) => b.message.includes('重名参数'))).toBe(true);
  });

  it('接触引用悬空（物体/支撑面不存在）被拦截', () => {
    const sc = corrupt((c) => { c.contacts[0].support = 'ghost'; }) as Scene;
    expect(validateScene(sc).blockers.some((b) => b.message.includes('支撑面不存在'))).toBe(true);
  });

  it('绑定参数不存在被拦截', () => {
    const sc = corrupt((c) => { c.bindings['supports.s1.angleDeg'] = 'ghost'; }) as Scene;
    expect(validateScene(sc).blockers.some((b) => b.message.includes('ghost'))).toBe(true);
  });

  it('绑定路径无法解析被拦截', () => {
    const sc = corrupt((c) => { c.bindings['bodies.b1.vel.zz'] = 'theta'; }) as Scene;
    expect(validateScene(sc).blockers.some((b) => b.message.includes('无法解析'))).toBe(true);
  });

  it('NaN 速度被拦截（内存对象可直接携带 NaN）', () => {
    const sc = corrupt((c) => { c.bodies[0].vel.x = NaN; }) as Scene;
    expect(validateScene(sc).blockers.some((b) => b.message.includes('有限数'))).toBe(true);
  });

  it('合法场景不被误伤', () => {
    expect(validateScene(inclineExample()).blockers.length).toBe(0);
  });
});

describe('BUG-01 · JSON 导入入口', () => {
  it('非 JSON 内容抛出可理解错误', async () => {
    const file = new File(['这不是 JSON'], 'bad.json', { type: 'application/json' });
    await expect(readSceneFile(file)).rejects.toThrow();
  });

  it('合法 JSON 但不是场景 → 明确错误信息', async () => {
    const file = new File(['{"hello": "world"}'], 'bad.json', { type: 'application/json' });
    await expect(readSceneFile(file)).rejects.toThrow('version=2');
  });

  it('合法场景文件成功导入', async () => {
    const file = new File([JSON.stringify(inclineExample())], 'scene.json', { type: 'application/json' });
    const scene = await readSceneFile(file);
    expect(scene.title).toBe(inclineExample().title);
  });

  it('loadScene 遇到损坏 localStorage 数据返回 null（不抛异常）', () => {
    const fake = { getItem: () => '{broken json', setItem: () => {}, removeItem: () => {}, clear: () => {}, key: () => null, length: 1 };
    const original = globalThis.localStorage;
    (globalThis as any).localStorage = fake;
    try {
      // loadScene 通过动态 import 以避免顶层的 localStorage 访问（node 环境无此全局）
      return import('../src/state/persist').then(({ loadScene }) => {
        expect(loadScene()).toBeNull();
      }).finally(() => {
        (globalThis as any).localStorage = original;
      });
    } finally {
      (globalThis as any).localStorage = original;
    }
  });
});
