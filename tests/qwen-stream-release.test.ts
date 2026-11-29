import { describe, expect, it } from 'vitest';
import { handler, type HandlerDeps } from '../functions/handler';
import { InterpretError } from '../functions/interpret';
import { MemoryQuotaStore, RateLimiter } from '../functions/rate-limit';
import type { QwenProvider } from '../functions/qwen';

const JOB = 'a'.repeat(64);
const IP = '203.0.113.7';

type QwenResult = () => Promise<{ status: number; body: Record<string, unknown> }>;

function mockQwen(resolve: QwenResult): QwenProvider {
  return {
    enabled: () => true,
    start: async () => ({ ok: true, jobId: JOB, resumed: false }),
    result: async () => resolve(),
  } as unknown as QwenProvider;
}

/** 单 IP 并发上限设为 1：只要槽位没释放，下一次 POST 必然 429。 */
function spyLimiter(opts: { gated?: boolean } = {}) {
  const events: string[] = [];
  const inner = new RateLimiter(new MemoryQuotaStore(), {
    minIntervalMs: 0, dailyPerIp: 20, dailyGlobal: 200,
    maxConcurrentPerIp: 1, maxConcurrentGlobal: 10, activeTtlMs: 900_000,
  });
  let openGate = () => {};
  const gate = new Promise<void>((resolve) => { openGate = resolve; });
  const limiter = {
    gate: (request: Request) => inner.gate(request),
    record: (request: Request, jobId?: string) => inner.record(request, jobId),
    check: (request: Request, jobId?: string) => inner.check(request, jobId),
    peek: (request: Request) => inner.peek(request),
    releaseJob: async (jobId: string) => {
      events.push('release');
      if (opts.gated) await gate;
      await inner.releaseJob(jobId);
      events.push('released');
    },
  } as unknown as RateLimiter;
  return { events, limiter, openGate };
}

function depsFor(qwen: QwenProvider, limiter: RateLimiter): HandlerDeps {
  return { client: () => { throw new Error('Cloud Agents must not be called'); }, qwen, limiter };
}

const post = (text: string) => new Request('http://site/functions/v1/app/interpret', {
  method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': IP }, body: JSON.stringify({ text }),
});
const poll = () => new Request(`http://site/functions/v1/app/interpret?job=${JOB}`, { headers: { 'x-forwarded-for': IP } });
const streamPayload = async (response: Response) => JSON.parse((await response.text()).trim());

describe('Qwen 流式结果路径的在飞并发槽释放（DEF-P4-2 / OBS-P4-1）', () => {
  it('终稿 200 释放并发槽，同 IP 下一次 POST 放行', async () => {
    const draft = { ok: true, scene: { version: 2 } };
    const { events, limiter } = spyLimiter();
    const deps = depsFor(mockQwen(async () => ({ status: 200, body: draft })), limiter);

    expect((await handler(post('题面一'), deps)).status).toBe(202);
    expect(await streamPayload(await handler(poll(), deps))).toEqual(draft);
    expect(events).toEqual(['release', 'released']);
    expect((await handler(post('题面二'), deps)).status).toBe(202);
  });

  it('result() 抛错（ai_draft_invalid 502）也释放并发槽', async () => {
    const { events, limiter } = spyLimiter();
    const deps = depsFor(mockQwen(async () => { throw new InterpretError('ai_draft_invalid', 502, 'bad draft'); }), limiter);

    expect((await handler(post('题面一'), deps)).status).toBe(202);
    const payload = await streamPayload(await handler(poll(), deps));
    expect(payload.ok).toBe(false);
    expect(payload.error).toBe('ai_draft_invalid');
    expect(events).toEqual(['release', 'released']);
    expect((await handler(post('题面二'), deps)).status).toBe(202);
  });

  it('pending 202 保留并发槽，同 IP 下一次 POST 被拒', async () => {
    const { events, limiter } = spyLimiter();
    const deps = depsFor(mockQwen(async () => ({ status: 202, body: { ok: true, pending: true, jobId: JOB, phase: 'generating' } })), limiter);

    expect((await handler(post('题面一'), deps)).status).toBe(202);
    const payload = await streamPayload(await handler(poll(), deps));
    expect(payload.pending).toBe(true);
    expect(events).toEqual([]);
    const blocked = await handler(post('题面二'), deps);
    expect(blocked.status).toBe(429);
    expect((await blocked.json()).error).toBe('rate_limited');
  });

  it('释放发生在 controller.close() 之前', async () => {
    const draft = { ok: true, scene: { version: 2 } };
    const { events, limiter, openGate } = spyLimiter({ gated: true });
    const deps = depsFor(mockQwen(async () => ({ status: 200, body: draft })), limiter);

    expect((await handler(post('题面一'), deps)).status).toBe(202);
    const polled = await handler(poll(), deps);

    let closed = false;
    const drained = polled.text().then((raw) => { closed = true; events.push('closed'); return raw; });
    await new Promise((resolve) => setTimeout(resolve, 30));
    // 释放已经开始但被闸门挡住；若 close() 在释放之前，流早就读完了。
    expect(events).toContain('release');
    expect(closed).toBe(false);

    openGate();
    expect(JSON.parse((await drained).trim())).toEqual(draft);
    expect(events).toEqual(['release', 'released', 'closed']);
  });
});
