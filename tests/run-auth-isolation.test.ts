import { describe, expect, it } from 'vitest';
import { vi } from 'vitest';
import { AuthStorage } from '@mariozechner/pi-coding-agent';
import { createRunAuthStorage } from '../src/main/agent/shared-auth';

vi.spyOn(AuthStorage, 'create').mockImplementation(() => AuthStorage.inMemory());

describe('run authentication isolation', () => {
  it('keeps concurrent provider overrides independent', async () => {
    const first = createRunAuthStorage();
    const second = createRunAuthStorage();
    expect(first).not.toBe(second);
    first.setRuntimeApiKey('anthropic', 'first-key');
    second.setRuntimeApiKey('anthropic', 'second-key');
    expect(await first.getApiKey('anthropic')).toBe('first-key');
    expect(await second.getApiKey('anthropic')).toBe('second-key');
    second.setRuntimeApiKey('anthropic', 'changed-key');
    expect(await first.getApiKey('anthropic')).toBe('first-key');
  });
});
