import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DatabaseInstance, SessionRow } from '../src/main/db/database';

vi.mock('electron', () => ({ app: { getPath: () => '/tmp' } }));

vi.mock('electron-store', () => {
  class MockStore {
    store: Record<string, unknown> = {};
    path = '/tmp/mock-config.json';
    get(key: string): unknown {
      return this.store[key];
    }
    set(key: string | Record<string, unknown>, value?: unknown): void {
      if (typeof key === 'string') {
        this.store[key] = value;
        return;
      }
      this.store = { ...this.store, ...key };
    }
    clear(): void {
      this.store = {};
    }
  }
  return { default: MockStore };
});

vi.mock('../src/main/agent/agent-runner', () => ({
  CoworkAgentRunner: class {
    run = vi.fn();
    cancel = vi.fn();
    handleQuestionResponse = vi.fn();
  },
}));

vi.mock('../src/main/mcp/mcp-config-store', () => ({
  mcpConfigStore: { getEnabledServers: () => [] },
}));

import { SessionManager } from '../src/main/session/session-manager';
import { configStore } from '../src/main/config/config-store';

function createStatefulDb(): DatabaseInstance {
  const rows = new Map<string, SessionRow>();
  return {
    sessions: {
      create: (session: SessionRow) => {
        rows.set(session.id, { ...session });
      },
      update: (id: string, updates: Partial<SessionRow>) => {
        const existing = rows.get(id);
        if (existing) rows.set(id, { ...existing, ...updates });
      },
      get: (id: string) => rows.get(id),
      getAll: () => [...rows.values()],
      delete: (id: string) => {
        rows.delete(id);
      },
    },
    messages: {
      create: vi.fn(),
      getBySessionId: () => [],
      delete: vi.fn(),
      deleteBySessionId: vi.fn(),
    },
    traceSteps: {
      create: vi.fn(),
      update: vi.fn(),
      getBySessionId: () => [],
      deleteBySessionId: vi.fn(),
    },
  } as unknown as DatabaseInstance;
}

function allowModels(...models: string[]): void {
  const config = configStore.getAll();
  const key = config.activeProfileKey;
  configStore.update({
    profiles: { [key]: { ...config.profiles[key]!, supportedModels: models } },
  });
}

describe('SessionManager.startSession status', () => {
  let db: DatabaseInstance;
  let sendToRenderer: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    configStore.set('apiKey', 'test-key');
    allowModels(configStore.getAll().model, 'new-model', 'model-a', 'model-b');
    db = createStatefulDb();
    sendToRenderer = vi.fn();
  });

  it('returns current supported models only for a valid session binding', () => {
    const manager = new SessionManager(db, sendToRenderer);
    const config = configStore.getAll();
    const row = {
      id: 'dto',
      title: 'dto',
      claude_session_id: null,
      openai_thread_id: null,
      status: 'idle',
      cwd: null,
      mounted_paths: '[]',
      allowed_tools: '[]',
      memory_enabled: 0,
      model: 'model-a',
      created_at: 1,
      updated_at: 1,
    } as SessionRow;
    db.sessions.create(row);
    expect(manager.listSessions()[0]).toMatchObject({
      supportedModels: [],
      modelBindingStatus: 'unbound',
    });
    db.sessions.update('dto', {
      config_set_id: config.activeConfigSetId,
      profile_key: config.activeProfileKey,
    });
    allowModels('model-a');
    expect(manager.listSessions()[0]).toMatchObject({ supportedModels: ['model-a'] });
    expect(JSON.stringify(manager.listSessions()[0])).not.toContain('test-key');
    allowModels('model-b');
    expect(manager.listSessions()[0]).toMatchObject({ supportedModels: ['model-b'] });
    allowModels();
    expect(manager.listSessions()[0].modelBindingStatus).toBe('empty');
    db.sessions.update('dto', { config_set_id: 'deleted' });
    expect(manager.listSessions()[0]).toMatchObject({
      supportedModels: [],
      modelBindingStatus: 'invalid',
    });
  });

  it('requires explicit binding for an old session and rejects a deleted binding', () => {
    const manager = new SessionManager(db, sendToRenderer);
    const config = configStore.getAll();
    db.sessions.create({
      id: 'old',
      title: 'old',
      claude_session_id: null,
      openai_thread_id: null,
      status: 'idle',
      cwd: null,
      mounted_paths: '[]',
      allowed_tools: '[]',
      memory_enabled: 0,
      model: 'old-model',
      created_at: 1,
      updated_at: 1,
    });
    const resolve = (
      manager as unknown as { resolveSessionConfig: (id: string) => unknown }
    ).resolveSessionConfig.bind(manager);
    expect(() => resolve('old')).toThrow(/尚未绑定/);
    expect(db.sessions.get('old')?.config_set_id).toBeFalsy();
    expect(() => manager.setModel('old', 'new-model')).toThrow(/尚未绑定/);
    expect(() =>
      manager.bindModelConfig('old', 'deleted', config.activeProfileKey, 'new-model')
    ).toThrow(/失效/);
    expect(() =>
      manager.bindModelConfig('old', config.activeConfigSetId, config.activeProfileKey, 'bad-model')
    ).toThrow(/失效/);
    db.sessions.update('old', { status: 'running' });
    expect(() =>
      manager.bindModelConfig('old', config.activeConfigSetId, config.activeProfileKey, 'new-model')
    ).toThrow(/运行期间/);
    db.sessions.update('old', { status: 'idle' });
    expect(db.sessions.get('old')?.config_set_id).toBeFalsy();
    manager.bindModelConfig('old', config.activeConfigSetId, config.activeProfileKey, 'new-model');
    expect(db.sessions.get('old')).toMatchObject({
      config_set_id: config.activeConfigSetId,
      profile_key: config.activeProfileKey,
      model: 'new-model',
    });
    expect(configStore.getAll().profiles[config.activeProfileKey]?.supportedModels).not.toContain(
      'old-model'
    );
    expect(() => manager.setModel('old', 'not-allowed')).toThrow(/支持列表/);
    db.sessions.update('old', { config_set_id: 'deleted' });
    expect(() => manager.setModel('old', 'another')).toThrow(/失效/);
    expect(db.sessions.get('old')?.model).toBe('new-model');
  });

  it('rejects explicitly cross-provider models without changing the session', async () => {
    configStore.set('provider', 'openai');
    configStore.set('apiKey', 'test-key');
    configStore.set('model', 'gpt-4.1');
    allowModels('gpt-4.1', 'openai/custom-model', 'anthropic/claude-test');
    const manager = new SessionManager(db, sendToRenderer);
    (manager as unknown as { processPrompt: () => Promise<void> }).processPrompt = vi
      .fn()
      .mockResolvedValue(undefined);
    const session = await manager.startSession('chat', 'first');
    expect(() => manager.setModel(session.id, 'anthropic/claude-test')).toThrow(/供应商/);
    manager.setModel(session.id, 'openai/custom-model');
    expect(db.sessions.get(session.id)?.model).toBe('openai/custom-model');
  });

  it('captures models at submission and preserves the last selection', async () => {
    const manager = new SessionManager(db, sendToRenderer);
    let release!: () => void;
    const blocked = new Promise<void>((resolve) => {
      release = resolve;
    });
    const processPrompt = vi
      .fn()
      .mockImplementationOnce(() => blocked)
      .mockResolvedValue(undefined);
    (manager as unknown as { processPrompt: typeof processPrompt }).processPrompt = processPrompt;
    const session = await manager.startSession(
      'New chat',
      'first',
      undefined,
      undefined,
      undefined,
      undefined,
      'model-a'
    );
    await manager.continueSession(session.id, 'second');
    manager.setModel(session.id, 'model-b');
    await manager.continueSession(session.id, 'third');
    release();
    await vi.waitFor(() => expect(processPrompt).toHaveBeenCalledTimes(3));
    expect(processPrompt.mock.calls.map((call) => call[3].model)).toEqual([
      'model-a',
      'model-a',
      'model-b',
    ]);
    expect(db.sessions.get(session.id)?.model).toBe('model-b');
    expect(() => manager.setModel(session.id, ' ')).toThrow();
    expect(db.sessions.get(session.id)?.model).toBe('model-b');
  });

  it('captures a credential-free role snapshot and rejects an unknown role', async () => {
    const manager = new SessionManager(db, sendToRenderer);
    (manager as unknown as { processPrompt: () => Promise<void> }).processPrompt = vi
      .fn()
      .mockResolvedValue(undefined);
    const preset = configStore.getAll().subagent.presets[0]!;
    await expect(
      manager.startSession(
        'bad',
        'hello',
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        'missing-role'
      )
    ).rejects.toThrow(/Agent/);
    expect(db.sessions.getAll()).toHaveLength(0);
    const session = await manager.startSession(
      'role',
      'hello',
      undefined,
      undefined,
      undefined,
      undefined,
      'model-a',
      preset.name
    );
    const stored = db.sessions.get(session.id)?.role_snapshot;
    expect(JSON.parse(stored!)).toMatchObject({
      name: preset.name,
      prompt: preset.prompt,
      model: 'model-a',
    });
    expect(stored).not.toContain('test-key');
    expect(manager.listSessions()[0]).not.toHaveProperty('role_snapshot');
  });

  it("returns the new session already marked 'running'", async () => {
    const manager = new SessionManager(db, sendToRenderer);
    (manager as unknown as { processPrompt: () => Promise<void> }).processPrompt = vi
      .fn()
      .mockResolvedValue(undefined);

    const session = await manager.startSession('New chat', 'hello');

    expect(session.status).toBe('running');
    expect(sendToRenderer).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'session.status',
        payload: expect.objectContaining({
          sessionId: session.id,
          status: 'running',
          updatedAt: expect.any(Number),
        }),
      })
    );
  });
});
