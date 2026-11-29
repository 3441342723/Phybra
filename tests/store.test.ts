import { describe, expect, it } from 'vitest';
import { flatThrowExample, inclineExample } from '../src/model/factory';
import { activeSolution, initStore, reducer, type Store } from '../src/state/store';
import { defaultLayout, fitPlaybackCamera, workspaceLayout } from '../src/state/layout';
import { withField } from '../src/state/editing';
import { solve } from '../src/solver';

function base(): Store {
  return initStore(inclineExample());
}

function r_of(st: Store) {
  const r = solve(st.present);
  if (!r.ok) throw new Error('示例不可解');
  return r.solution;
}

function anglePath(store: Store): string {
  return Object.keys(store.present.bindings).find((p) => p.endsWith('angleDeg'))!;
}

describe('编辑 / 播放 / 视图状态分离', () => {
  it('修改物理条件：暂停播放、回到初始时刻、正式结果标记待更新', () => {
    let st = base();
    const r = solve(st.present);
    if (!r.ok) throw new Error('示例不可解');
    st = reducer(st, { type: 'formalResult', rev: st.present.rev, result: { solution: r.solution, report: null } });
    st = reducer(st, { type: 'play' });
    st = reducer(st, { type: 'tick', elapsed: 1.2, tEnd: 5 });
    const next = { ...st.present, gravity: 10, rev: st.present.rev + 1 };
    st = reducer(st, { type: 'apply', scene: next });
    expect(st.playback).toEqual({ mode: 'idle', t: 0 });
    expect(st.formal.status).toBe('stale');
    expect(st.formal.solution).not.toBeNull();
  });

  it.each(['apply', 'transient'] as const)('拒绝的冲突编辑 %s 不改变播放、正式结果或撤销栈', (type) => {
    let st = base();
    const result = solve(st.present);
    if (!result.ok) throw new Error('示例不可解');
    st = reducer(st, { type: 'formalResult', rev: st.present.rev, result: { solution: result.solution, report: null } });
    st = reducer(st, { type: 'play' });
    st = reducer(st, { type: 'tick', elapsed: 0.5, tEnd: result.solution.tEnd });
    const bodyId = st.present.bodies[0].id;
    st.present.bindings[`bodies.${bodyId}.vel.x`] = 'theta';
    st.present.bindings[`bodies.${bodyId}.vel.y`] = 'theta';
    const rejected = withField(st.present, `bodies.${bodyId}.vel`, { x: 1, y: 2 });
    expect(rejected).toBe(st.present);
    expect(reducer(st, { type, scene: rejected })).toBe(st);
  });

  it('缩放与平移不改变场景与 rev，不触发重算', () => {
    let st = base();
    const before = st.present;
    const formalBefore = st.formal;
    st = reducer(st, { type: 'camera', camera: { scale: 99, ox: -30, oy: 120 } });
    expect(st.present).toBe(before);
    expect(st.formal).toBe(formalBefore);
    expect(activeSolution(st)).toBeNull();
  });

  it('拖动时间轴只改变观察时刻', () => {
    let st = base();
    const before = st.present;
    st = reducer(st, { type: 'scrub', t: 1.5 });
    expect(st.present).toBe(before);
    expect(st.playback.t).toBe(1.5);
  });

  it('重置播放保留最后确认的初始场景', () => {
    let st = base();
    const before = st.present;
    st = reducer(st, { type: 'scrub', t: 2 });
    st = reducer(st, { type: 'resetPlayback' });
    expect(st.present).toBe(before);
    expect(st.playback).toEqual({ mode: 'idle', t: 0 });
  });

  it('一次连续拖动 = 一步撤销', () => {
    let st = base();
    const original = st.present;
    const path = anglePath(st);
    st = reducer(st, { type: 'beginGesture' });
    for (const angle of [31, 33, 36, 40]) {
      st = reducer(st, { type: 'transient', scene: withField(st.present, path, angle) });
    }
    st = reducer(st, { type: 'endGesture' });
    expect(st.past.length).toBe(1);
    expect(st.present.params.find((p) => p.name === 'theta')?.value).toBe(40);
    st = reducer(st, { type: 'undo' });
    expect(st.present).toBe(original);
    expect(st.past.length).toBe(0);
    expect(st.future.length).toBe(1);
    st = reducer(st, { type: 'redo' });
    expect(st.present.params.find((p) => p.name === 'theta')?.value).toBe(40);
  });

  it('直接编辑属性：每次提交一步，撤销可回退', () => {
    let st = base();
    st = reducer(st, { type: 'apply', scene: { ...st.present, gravity: 10, rev: st.present.rev + 1 } });
    expect(st.present.gravity).toBe(10);
    st = reducer(st, { type: 'undo' });
    expect(st.present.gravity).toBe(9.8);
  });

  it('撤销重做清理删除确认，避免已卸载的确认框无法再次打开', () => {
    let st = base();
    const next = flatThrowExample();
    st = reducer(st, { type: 'apply', scene: next });
    st = reducer(st, { type: 'confirmDelete', id: next.bodies[0].id });
    st = reducer(st, { type: 'undo' });
    expect(st.confirmDelete).toBeNull();
    st = reducer(st, { type: 'redo' });
    expect(st.confirmDelete).toBeNull();
  });

  it('AI 草稿替换场景可一步撤销', () => {
    let st = base();
    const before = st.present;
    const draftScene = flatThrowExample();
    st = reducer(st, { type: 'apply', scene: { ...draftScene, rev: before.rev + 1 } });
    expect(st.present.bodies[0].kind).toBe('projectile');
    st = reducer(st, { type: 'undo' });
    expect(st.present).toBe(before);
  });

  it('activeSolution 只接受与当前 rev 一致的结果', () => {
    let st = base();
    const r = solve(st.present);
    if (!r.ok) throw new Error('示例不可解');
    st = reducer(st, { type: 'previewResult', rev: st.present.rev, result: { solution: r.solution, report: null } });
    expect(activeSolution(st)).toBe(r.solution);
    st = reducer(st, { type: 'apply', scene: { ...st.present, gravity: 10, rev: st.present.rev + 1 } });
    expect(activeSolution(st)).toBeNull();
  });

  it('迟到的预览结果不会覆盖新场景', () => {
    let st = base();
    const oldRev = st.present.rev;
    const r = solve(st.present);
    if (!r.ok) throw new Error('示例不可解');
    st = reducer(st, { type: 'apply', scene: { ...st.present, gravity: 10, rev: oldRev + 1 } });
    st = reducer(st, { type: 'previewResult', rev: oldRev, result: { solution: r.solution, report: null } });
    expect(st.preview.solution).toBeNull();
  });
  it('apply/load 递增 fitSeq 触发自动取景（DEF-037）',()=>{
    let st=base();
    expect(st.fitSeq).toBe(0);
    st=reducer(st,{type:'apply',scene:{...st.present,rev:st.present.rev+1}});
    expect(st.fitSeq).toBe(1);
    st=reducer(st,{type:'load',scene:inclineExample()});
    expect(st.fitSeq).toBe(2);
  });
  it('播放取景允许缩小到千米尺度（DEF-037）',()=>{
    const cam={scale:46,ox:90,oy:380};
    const points=[{x:0,y:0.8},{x:4285,y:8572}];
    const layout=workspaceLayout(defaultLayout(),1200,800,null);
    const fitted=fitPlaybackCamera(cam,points,layout,1200,800);
    expect(fitted.scale).toBeLessThan(1);
    expect(fitted.scale).toBeGreaterThan(0.02);
  });
});

describe('BUG-04 · 状态/撤销/保存恢复边界', () => {
  it('播放中编辑 → 播放重置；载入场景 → 历史清空', () => {
    let st = base();
    st = reducer(st, { type: 'formalResult', rev: st.present.rev, result: { solution: r_of(st), report: null } });
    st = reducer(st, { type: 'play' });
    expect(st.playback.mode).toBe('playing');
    st = reducer(st, { type: 'apply', scene: { ...st.present, gravity: 9, rev: st.present.rev + 1 } });
    expect(st.playback).toEqual({ mode: 'idle', t: 0 });
    st = reducer(st, { type: 'play' });
    st = reducer(st, { type: 'load', scene: inclineExample() });
    expect(st.playback.mode).toBe('idle');
    expect(st.past.length).toBe(0);
  });

  it('迟到预览与迟到正式结果（rev 不匹配）被忽略', () => {
    let st = base();
    const formal = { solution: r_of(st), report: null };
    const stale = st.present.rev + 5;
    st = reducer(st, { type: 'formalResult', rev: stale, result: formal });
    expect(st.formal.forRev).not.toBe(stale);
    st = reducer(st, { type: 'previewResult', rev: stale, result: { solution: r_of(st), report: null } });
    expect(st.preview.status).toBe('none');
  });

  it('撤销后重新编辑 → 重做分支清空', () => {
    let st = base();
    const original = st.present;
    st = reducer(st, { type: 'apply', scene: { ...st.present, gravity: 9, rev: st.present.rev + 1 } });
    st = reducer(st, { type: 'undo' });
    expect(st.present).toBe(original);
    st = reducer(st, { type: 'apply', scene: { ...st.present, gravity: 8, rev: st.present.rev + 1 } });
    expect(st.future.length).toBe(0);
    expect(reducer(st, { type: 'redo' }).present).toBe(st.present);
  });

  it('存储不可用：保存/读取抛异常不影响调用方', async () => {
    const throwing = {
      getItem: () => { throw new Error('quota'); },
      setItem: () => { throw new Error('quota'); },
      removeItem: () => {}, clear: () => {}, key: () => null, length: 0,
    };
    const original = (globalThis as any).localStorage;
    (globalThis as any).localStorage = throwing;
    try {
      const { loadScene, saveScene, loadCamera } = await import('../src/state/persist');
      expect(() => saveScene(inclineExample())).not.toThrow();
      expect(loadScene()).toBeNull();
      expect(loadCamera()).toBeNull();
    } finally {
      (globalThis as any).localStorage = original;
    }
  });

  it('视图数据损坏 → 返回 null 并回退默认', async () => {
    const { loadCamera, loadSnap } = await import('../src/state/persist');
    const fake = (stored: string) => ({ getItem: () => stored, setItem: () => {}, removeItem: () => {}, clear: () => {}, key: () => null, length: 1 });
    const original = (globalThis as any).localStorage;
    try {
      (globalThis as any).localStorage = fake('{"scale":"x","ox":0,"oy":0}');
      expect(loadCamera()).toBeNull();
      (globalThis as any).localStorage = fake('{"scale":0,"ox":0,"oy":0}');
      expect(loadCamera()).toBeNull();
      (globalThis as any).localStorage = fake('{"enabled":"yes","step":1}');
      expect(loadSnap()).toBeNull();
      void 0;
    } finally {
      (globalThis as any).localStorage = original;
    }
  });

  it('导出 → 导入保持模型等价', async () => {
    const { readSceneFile } = await import('../src/state/persist');
    const scene = inclineExample();
    const file = new File([JSON.stringify(scene, null, 2)], 'scene.json', { type: 'application/json' });
    const imported = await readSceneFile(file);
    expect(imported).toEqual(scene);
  });
});
