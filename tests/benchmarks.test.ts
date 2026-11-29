// P5.2 物理基准题：20 道，覆盖直线运动 4、抛体 4、斜面摩擦 5、连续轨道 4、单位/错误条件 3。
// 每道题的题面与推导见 benchmarks/README.md；期望值均按物理公式独立推导，
// 与现有测试用例刻意避开重复数值。人工核对立档见 benchmarks/README.md 末尾。
import { describe, expect, it } from 'vitest';
import { baseScene, makeAsk, makeBlock, makeContact, makeSupport } from '../src/model/factory';
import { solve } from '../src/solver';
import { answer, close, incline, kin, ok, projectile } from './helpers';
import type { Scene } from '../src/model/types';

const SIN30 = 0.5;
const COS30 = Math.sqrt(3) / 2;

describe('P5.2 基准题 · 匀变速直线运动', () => {
  // B01 题面：物体从静止沿水平面匀加速，a=3 m/s²。求 2 s 末的速度与位移。
  // 推导：v = at = 6 m/s；x = ½at² = 6 m。
  it('B01 从静止匀加速', () => {
    const sol = ok(solve(kin({ v0: 0, accel: 3, length: 40, asks: [makeAsk('at_time', { t: 2 })] })));
    const askId = sol.answers.find((a) => a.id.endsWith('.x'))!.id.split('.')[0];
    close(answer(sol, `${askId}.v`).value, 6);
    close(answer(sol, `${askId}.x`).value, 6);
  });

  // B02 题面：水平面 μk=0.5，物体以 9 m/s 滑出，g=10。求停下时间与滑行距离。
  // 推导：a = -μk·g = -5 m/s²；t = 9/5 = 1.8 s；x = 9²/(2·5) = 8.1 m。
  it('B02 摩擦减速到停止', () => {
    const sol = ok(solve(kin({ v0: 9, mu_k: 0.5, g: 10 })));
    close(answer(sol, 'accel').value, -5);
    close(answer(sol, 'rest_t').value, 1.8);
    close(answer(sol, 'rest_x').value, 8.1);
  });

  // B03 题面：物体以 6 m/s 向左滑上水平面（取左为负），μk=0.2，g=10。
  // 推导：摩擦与运动反向，a = +2 m/s²；t = 3 s 停止；x = -6·3 + ½·2·9 = -9 m。
  it('B03 反向滑行被摩擦停住', () => {
    const sol = ok(solve(kin({ v0: -6, mu_k: 0.2, g: 10, s0: 100, asks: [makeAsk('rest')] })));
    close(answer(sol, 'accel').value, 2);
    close(answer(sol, 'rest_t').value, 3);
    close(sol.evalAt(3).s, 91);
  });

  // B04 题面：物体以 10 m/s 运动，外加加速度 -2 m/s²（制动）。求速度降到 4 m/s 的时刻与位移。
  // 推导：t = (10-4)/2 = 3 s；x = 10·3 - ½·2·9 = 21 m。
  it('B04 制动到指定速度', () => {
    const sol = ok(solve(kin({ v0: 10, accel: -2, length: 400, asks: [makeAsk('at_velocity', { v: 4 })] })));
    close(sol.answers.find((a) => a.label.includes('4'))!.value, 3);
  });
});

describe('P5.2 基准题 · 平抛与斜抛', () => {
  // B05 题面：从 20 m 高处以 3 m/s 水平抛出，g=10。求落地时间、水平距离、落地速率。
  // 推导：t = √(2h/g) = 2 s；x = 6 m；v = √(3² + 20²) = √409 ≈ 20.2237 m/s。
  it('B05 平抛', () => {
    const sol = ok(solve(projectile({ y: 20, vx: 3, vy: 0, g: 10 })));
    close(answer(sol, 'land_t').value, 2);
    close(answer(sol, 'land_range').value, 6);
    close(answer(sol, 'land_v').value, Math.hypot(3, 20), 1e-9);
  });

  // B06 题面：以 vx=8、vy=6 斜抛，g=10。求落地时间/距离、最高点；并求高度回到 1 m 的两个时刻。
  // 推导：land_t = 2·6/10 = 1.2 s；range = 9.6 m；apex_t = 0.6 s；apex_h = 1.8 m；
  //       y=1：5t² - 6t + 1 = 0 → t = 0.2 / 1.0（多解）。
  it('B06 斜抛全问 + 多解时刻', () => {
    const sol = ok(solve(projectile({ y: 0, vx: 8, vy: 6, g: 10, asks: [makeAsk('landing'), makeAsk('apex'), makeAsk('at_height', { y: 1 })] })));
    close(answer(sol, 'land_t').value, 1.2);
    close(answer(sol, 'land_range').value, 9.6);
    close(answer(sol, 'apex_t').value, 0.6);
    close(answer(sol, 'apex_h').value, 1.8);
    // 多解断言见下方 it.fails：当前求解器只返回上升段时刻（缺陷）。
  });

  // 已知缺陷（关联 BUG-03）：at_height 命中两个时刻时只返回上升段解，
  // 违反 PLAN“多解时列出所有解及各自成立条件”。修复后反转此用例。
  it.fails('B06-defect 下降段时刻缺失（多解未完整列出）', () => {
    const sol = ok(solve(projectile({ y: 0, vx: 8, vy: 6, g: 10, asks: [makeAsk('landing'), makeAsk('apex'), makeAsk('at_height', { y: 1 })] })));
    const heightAnswers = sol.answers.filter((a) => a.label.includes('1 m') || a.label.includes('1m'));
    expect(heightAnswers.length).toBeGreaterThanOrEqual(2);
  });

  // B07 题面：从 45 m 高处以 4 m/s 平抛，g=10。求落地时间与水平距离。
  // 推导：t = √(2·45/10) = 3 s；x = 12 m。
  it('B07 高楼平抛', () => {
    const sol = ok(solve(projectile({ y: 45, vx: 4, vy: 0, g: 10 })));
    close(answer(sol, 'land_t').value, 3);
    close(answer(sol, 'land_range').value, 12);
  });

  // B08 题面：45° 斜抛，vx=vy=5，g=10。求飞行时间、射程、最大高度。
  // 推导：t = 2·5/10 = 1 s；R = 5 m；H = 5²/(2·10) = 1.25 m。
  it('B08 45 度斜抛', () => {
    const sol = ok(solve(projectile({ y: 0, vx: 5, vy: 5, g: 10 })));
    close(answer(sol, 'land_t').value, 1);
    close(answer(sol, 'land_range').value, 5);
    close(answer(sol, 'apex_h').value, 1.25);
  });
});

describe('P5.2 基准题 · 斜面与摩擦', () => {
  // B09 题面：3-4-5 斜面（sinθ=0.6, cosθ=0.8），L=5，μs=0.4，μk=0.25，从顶端静止下滑，g=10。
  // 推导：a = g(sinθ - μk·cosθ) = 10(0.6-0.2) = 4 m/s²；
  //       v = √(2aL) = √40 ≈ 6.3246；t = √(2L/a) = √10 ≈ 1.5811 s。
  it('B09 下滑到底端', () => {
    const sol = ok(solve(incline({ angle: 36.869897645844, mu_s: 0.4, mu_k: 0.25, g: 10, length: 5, s0: 5 })));
    close(answer(sol, 'accel').value, -4, 1e-9);
    close(answer(sol, 'end_v').value, Math.sqrt(40), 1e-9);
    close(answer(sol, 'end_t').value, Math.sqrt(2.5), 1e-9);
  });

  // B10 题面：3-4-5 斜面，μs=0.75 > tanθ=0.6，静止释放。求运动状态。
  // 推导：最大静摩擦足以平衡重力分量 → 自锁静止，不到达端点。
  it('B10 自锁', () => {
    const sol = ok(solve(incline({ angle: 36.869897645844, mu_s: 0.8, mu_k: 0.6, u: 0 })));
    expect(answer(sol, 'friction').text).toContain('静止');
    expect(answer(sol, 'end_t').value).toBeNull();
  });

  // B11 题面：μs 恰等于 tanθ=0.75（3-4-5）。求运动状态（临界）。
  // 推导：临界状态仍静止（合力不为正）。
  it('B11 摩擦临界', () => {
    const sol = ok(solve(incline({ angle: 36.869897645844, mu_s: 0.75, mu_k: 0.1, u: 0 })));
    expect(answer(sol, 'friction').text).toContain('静止');
  });

  // B12 题面：3-4-5 斜面 L=10，物体在距底端 1 m 处以 4 m/s 沿面向上运动，μs=0.8，μk=0.25，g=10。
  // 推导：上滑 a = -g(sinθ+μk·cosθ) = -(6+2) = -8 m/s²；t停 = 0.5 s；
  //       停在距底端 1 + (4·0.5 - ½·8·0.25) = 2 m；μs=0.8 > tanθ=0.6 → 自锁，不到端点。
  it('B12 上滑减速后自锁', () => {
    const sol = ok(solve(incline({ angle: 36.869897645844, mu_s: 0.8, mu_k: 0.25, u: 4, s0: 1, length: 10, g: 10 })));
    close(sol.events.find((e) => e.kind === 'rest')!.t, 0.5, 1e-9);
    close(sol.evalAt(0.5).s, 2, 1e-9);
    expect(sol.events.some((e) => e.kind === 'end_of_support')).toBe(false);
    expect(answer(sol, 'end_t').note).toContain('静止');
  });

  // B13 题面：θ=30 斜面 L=20，距底端 1 m 处以 2 m/s 上滑，μs=0.2，μk=0.1，g=10。
  // 推导：a上 = -10(0.5+0.1·cos30) = -5.86603；t停 = 0.341；滑回 a下 = 10(0.5-0.1·cos30) = 4.13397；
  //       两段到达底端：end_t = t停 + √(2·s停/a下) ≈ 1.1459 s；end_v = a下·t下 ≈ 3.3272 m/s。
  it('B13 上滑越顶转下滑（两段）', () => {
    const sol = ok(solve(incline({ mu_s: 0.2, mu_k: 0.1, u: 2, s0: 1, length: 20, g: 10 })));
    const aUp = -10 * (SIN30 + 0.1 * COS30);
    const aDown = -10 * (SIN30 - 0.1 * COS30);
    const tRest = -2 / aUp;
    const sRest = 1 + 2 * tRest + 0.5 * aUp * tRest * tRest;
    const tDown = Math.sqrt((2 * sRest) / -aDown);
    close(answer(sol, 'end_t').value, tRest + tDown, 1e-8);
    close(answer(sol, 'end_v').value, -aDown * tDown, 1e-8);
    expect(sol.stages.length).toBe(2);
  });
});

describe('P5.2 基准题 · 连续轨道', () => {
  // B15 题面：两段各 20 m 光滑水平轨道相连，物体以 1 m/s 通过。求经过连接点与到达末端的时间。
  // 推导：连接点 t = 20 s；末端 t = 40 s（速率不变）。
  it('B15 两段光滑水平轨道', () => {
    const sc = ((): Scene => {
      const s = baseScene('B15');
      s.gravity = 10;
      const first = makeSupport('horizontal', { x: 0, y: 0 }, 20, 0);
      const second = makeSupport('horizontal', { x: 20, y: 0 }, 20, 0);
      const block = makeBlock(first.id, 0);
      block.vel = { x: 1, y: 0 };
      s.supports = [first, second];
      s.bodies = [block];
      s.contacts = s.supports.map((sup) => makeContact(block.id, sup.id, 0, 0));
      s.asks = [makeAsk('end_of_support')];
      return s;
    })();
    const sol = ok(solve(sc));
    close(sol.events.find((e) => e.kind === 'junction')!.t, 20);
    close(answer(sol, 'end_t').value, 40);
    close(sol.tEnd, 40);
  });

  // B16 题面：光滑斜面（θ=30°，L=5，高 2.5 m）底端接 5 m 水平面，μk=0.2，g=10。物体从斜面顶端静止下滑。
  // 推导：底端 v = √(2·g·h) = √50 ≈ 7.0711，t斜 = √(2L/(g sin30)) = 1.4142；
  //       水平 a = -2 m/s²，5 m 内 v = √(50-20) = √30 ≈ 5.4772，t平 = (7.0711-5.4772)/2 ≈ 0.7970；
  //       end_t ≈ 2.2112 s。
  it('B16 光滑斜面接摩擦水平面', () => {
    const sc = ((): Scene => {
      const s = baseScene('B16');
      s.gravity = 10;
      const ramp = makeSupport('incline', { x: 0, y: 2.5 }, 5, -30);
      const flat = makeSupport('horizontal', { x: 5 * COS30, y: 2.5 - 5 * SIN30 }, 5, 0);
      const block = makeBlock(ramp.id, 0);
      s.supports = [ramp, flat];
      s.bodies = [block];
      s.contacts = [makeContact(block.id, s.supports[0].id, 0, 0), makeContact(block.id, s.supports[1].id, 0.2, 0.2)];
      s.asks = [makeAsk('end_of_support')];
      return s;
    })();
    const sol = ok(solve(sc));
    const tRamp = Math.sqrt((2 * 5) / (10 * SIN30));
    const vJunction = 10 * SIN30 * tRamp;
    const vEnd = Math.sqrt(vJunction * vJunction - 2 * 2 * 5);
    close(answer(sol, 'end_t').value, tRamp + (vJunction - vEnd) / 2, 1e-3);
    close(answer(sol, 'end_v').value, vEnd, 1e-3);
    close(sol.tEnd, tRamp + (vJunction - vEnd) / 2, 1e-3);
  });

  // B17 题面：V 形轨道，左坡（θ=30°，L=5，高 2.5 m）光滑，右坡（θ=30°，L=4，高 2 m）光滑。
  // 物体从左坡顶端静止下滑。求到达右坡顶端的时间与速率。
  // 推导：谷底 v = √50 ≈ 7.0711；右坡减速 a = g·sin30 = 5，爬 2 m 后
  //       v = √(50-2·5·2) = √10 ≈ 3.1623，t上 = (7.0711-3.1623)/5 ≈ 0.7818；end_t ≈ 2.1960 s。
  it('B17 V 形轨道冲上右坡顶端', () => {
    const sc = ((): Scene => {
      const s = baseScene('B17');
      s.gravity = 10;
      const left = makeSupport('incline', { x: 0, y: 2.5 }, 5, -30);
      const right = makeSupport('incline', { x: 5 * COS30, y: 2.5 - 5 * SIN30 }, 4, 30);
      const block = makeBlock(left.id, 0);
      s.supports = [left, right];
      s.bodies = [block];
      s.contacts = s.supports.map((sup) => makeContact(block.id, sup.id, 0, 0));
      s.asks = [makeAsk('end_of_support')];
      return s;
    })();
    const sol = ok(solve(sc));
    const tDown = Math.sqrt((2 * 5) / (10 * SIN30));
    const vJunction = 10 * SIN30 * tDown;
    const vTop = Math.sqrt(vJunction * vJunction - 2 * 10 * SIN30 * 4);
    close(answer(sol, 'end_t').value, tDown + (vJunction - vTop) / (10 * SIN30), 1e-3);
    close(answer(sol, 'end_v').value, vTop, 1e-3);
  });

  // B18 题面：三段水平轨道：3 m（μk=0.2）+ 2 m（光滑）+ 3 m（μk=0.2），v0=6 m/s，g=10。
  // 推导：v1 = √(36-12) = 4.8990；中段不变；v3 = √(24-12) = 3.4641；
  //       end_t = (6-4.899)/2 + 2/4.899 + (4.899-3.464)/2 ≈ 1.6761 s。
  it('B18 三段水平轨道', () => {
    const sc = ((): Scene => {
      const s = baseScene('B18');
      s.gravity = 10;
      const a = makeSupport('horizontal', { x: 0, y: 0 }, 3, 0);
      const b = makeSupport('horizontal', { x: 3, y: 0 }, 2, 0);
      const c = makeSupport('horizontal', { x: 5, y: 0 }, 3, 0);
      const block = makeBlock(a.id, 0);
      block.vel = { x: 6, y: 0 };
      s.supports = [a, b, c];
      s.bodies = [block];
      s.contacts = [
        makeContact(block.id, a.id, 0.2, 0.2),
        makeContact(block.id, b.id, 0, 0),
        makeContact(block.id, c.id, 0.2, 0.2),
      ];
      s.asks = [makeAsk('end_of_support')];
      return s;
    })();
    const sol = ok(solve(sc));
    const v1 = Math.sqrt(36 - 2 * 2 * 3);
    const v3 = Math.sqrt(v1 * v1 - 2 * 2 * 3);
    close(answer(sol, 'end_v').value, v3, 1e-6);
    close(answer(sol, 'end_t').value, (6 - v1) / 2 + 2 / v1 + (v1 - v3) / 2, 1e-6);
  });
});

describe('P5.2 基准题 · 单位与错误条件', () => {
  // B19 题面：水平面 μk=0.5，物体以 54 km/h 滑出，g=10。
  // 推导（人工换算）：54 km/h = 15 m/s；a = -5 m/s²；t = 3 s；x = 22.5 m。
  it('B19 单位换算 km/h → m/s', () => {
    const sol = ok(solve(kin({ v0: 15, mu_k: 0.5, g: 10 })));
    close(answer(sol, 'accel').value, -5);
    close(answer(sol, 'rest_t').value, 3);
    close(answer(sol, 'rest_x').value, 22.5);
  });

  // B20 题面：斜面滑块但完全未给摩擦因数（μs、μk 均缺）。期望：明确提示条件不足，不输出数值。
  it('B20 缺摩擦参数 → 条件不足', () => {
    const result = solve(incline({ mu_s: null, mu_k: null, s0: 5 }));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.report.blockers.length).toBeGreaterThan(0);
  });

  // B21 题面组合：a) 匀加速物体（a=+2）被要求"何时停下" → 条件矛盾；
  //              b) 滑块初始位置 s0=6 超出 L=5 的支撑面 → 超范围拒绝。
  it('B21b 超范围：s0 超出支撑面长度 → 拒绝求解', () => {
    const outOfRange = solve(incline({ mu_s: 0.4, mu_k: 0.3, s0: 6, length: 5 }));
    expect(outOfRange.ok).toBe(false);
  });

  // 已知缺陷（关联 BUG-01/BUG-03）：匀加速物体被问“何时停止”，求解器未报矛盾，
  // 而是静默改答端点时间，违反 PLAN“明确提示矛盾”。修复后反转此用例。
  it.fails('B21a-defect 加速物体询问停止时间应报矛盾', () => {
    const conflict = solve(kin({ v0: 10, accel: 2, length: 400, asks: [makeAsk('rest')] }));
    expect(conflict.ok).toBe(false);
  });
});
