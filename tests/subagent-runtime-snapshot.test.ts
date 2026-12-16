import { describe, expect, it, vi } from 'vitest';
import { SubagentExtension } from '../src/main/agent/subagent-extension';
import { configStore } from '../src/main/config/config-store';
import type { Session } from '../src/renderer/types';

vi.mock('electron', () => ({ app: { getPath: () => '/tmp', isPackaged: false } }));
vi.mock('electron-store', () => ({
  default: class {
    store = {};
    path = '/tmp/test-config';
    get() {
      return undefined;
    }
    set() {}
  },
}));

describe('subagent runtime snapshot', () => {
  it('uses the parent turn config rather than rereading global configuration', async () => {
    const snapshot = { ...configStore.getAll(), subagentConfigError: 'turn-config-invalid' };
    const extension = new SubagentExtension(() => null, vi.fn());
    const result = await extension.beforeSessionRun({
      session: { id: 's' } as Session,
      prompt: '',
      existingMessages: [],
      isColdStart: true,
      runtimeConfig: snapshot,
    });
    const tool = result.customTools![0];
    const output = await tool.execute('call', { task: 'test' }, undefined, undefined, {} as never);
    expect(JSON.stringify(output)).toContain('Subagent configuration error');
  });
});
