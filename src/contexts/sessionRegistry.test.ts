import { describe, expect, it, vi } from 'vitest';

// applySessionRecord mantığının çekirdek davranışını test ederiz: aynı oturum
// kaydının ikinci çağrısı apply'i hiç çalıştırmamalı. Context içindeki mantık
// RPC tabanlı olduğundan burada eşdeğer kilitleme desenini doğruluyoruz.

function createRegistry() {
  const applied = new Map<string, Set<string>>();
  const locks = new Map<string, Promise<void>>();
  return {
    async apply(sessionKey: string | undefined, dedupeKey: string, apply: () => Promise<boolean>) {
      if (!sessionKey) return apply();
      if (applied.get(sessionKey)?.has(dedupeKey)) return;
      const lockKey = `${sessionKey}:${dedupeKey}`;
      const previous = locks.get(lockKey);
      const task = (async () => {
        if (previous) {
          await previous;
          return;
        }
        const ok = await apply();
        if (ok) {
          const set = applied.get(sessionKey) ?? new Set<string>();
          set.add(dedupeKey);
          applied.set(sessionKey, set);
        }
      })();
      locks.set(lockKey, task);
      try {
        await task;
      } finally {
        locks.delete(lockKey);
      }
    },
    isApplied(sessionKey: string, dedupeKey: string) {
      return applied.get(sessionKey)?.has(dedupeKey) ?? false;
    },
  };
}

describe('oyun oturumu çift kayıt önleme', () => {
  it('aynı oturum + anahtar ikinci kez uygulansın diye çağrılsa bile apply çalışmaz', async () => {
    const registry = createRegistry();
    const apply = vi.fn(async () => true);

    await registry.apply('session-1', 'game:s1:true', apply);
    await registry.apply('session-1', 'game:s1:true', apply);

    expect(apply).toHaveBeenCalledTimes(1);
    expect(registry.isApplied('session-1', 'game:s1:true')).toBe(true);
  });

  it('farklı cümleler aynı oturumda ayrı ayrı uygulanır', async () => {
    const registry = createRegistry();
    const apply = vi.fn(async () => true);

    await registry.apply('session-1', 'game:s1:true', apply);
    await registry.apply('session-1', 'game:s2:false', apply);

    expect(apply).toHaveBeenCalledTimes(2);
  });

  it('farklı oturumlarda aynı cümle ayrı ayrı uygulanır', async () => {
    const registry = createRegistry();
    const apply = vi.fn(async () => true);

    await registry.apply('session-1', 'game:s1:true', apply);
    await registry.apply('session-2', 'game:s1:true', apply);

    expect(apply).toHaveBeenCalledTimes(2);
  });

  it('uygulama false dönerse kayıt izi eklenmez ve yeniden denenebilir', async () => {
    const registry = createRegistry();
    let shouldFail = true;
    const apply = vi.fn(async () => {
      if (shouldFail) {
        shouldFail = false;
        return false;
      }
      return true;
    });

    await registry.apply('session-1', 'game:s1:true', apply);
    expect(registry.isApplied('session-1', 'game:s1:true')).toBe(false);
    await registry.apply('session-1', 'game:s1:true', apply);
    expect(apply).toHaveBeenCalledTimes(2);
    expect(registry.isApplied('session-1', 'game:s1:true')).toBe(true);
  });

  it('sessionKey yoksa uygular ama iz tutmaz (eski davranış)', async () => {
    const registry = createRegistry();
    const apply = vi.fn(async () => true);
    await registry.apply(undefined, 'game:s1:true', apply);
    await registry.apply(undefined, 'game:s1:true', apply);
    expect(apply).toHaveBeenCalledTimes(2);
  });

  it('eş zamanlı çift çağrıda apply tek kez çalışır', async () => {
    const registry = createRegistry();
    const apply = vi.fn(async () => {
      await new Promise((resolve) => setTimeout(resolve, 10));
      return true;
    });

    await Promise.all([
      registry.apply('session-1', 'game:s1:true', apply),
      registry.apply('session-1', 'game:s1:true', apply),
    ]);
    expect(apply).toHaveBeenCalledTimes(1);
  });
});
