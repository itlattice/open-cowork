import { describe, expect, it } from 'vitest';
import {
  createRoleSessionSnapshot,
  filterRoleSessionTools,
  parseRoleSessionSnapshot,
  resolveRoleSkillPaths,
} from '../../main/agent/role-session-policy';
import { buildPiSessionRuntimeSignature } from '../../main/agent/pi-session-runtime';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

describe('independent role session policy', () => {
  it('captures independent copies of role arrays without credentials', () => {
    const role = {
      name: 'reader',
      prompt: 'review',
      model: 'model',
      skills: ['builtin:review'],
      allowedTools: ['read'],
      apiKey: 'secret',
    };
    const snapshot = createRoleSessionSnapshot(role);
    role.skills.push('global:other');
    role.allowedTools.push('bash');
    expect(snapshot).toEqual({
      version: 1,
      name: 'reader',
      prompt: 'review',
      model: 'model',
      skills: ['builtin:review'],
      allowedTools: ['read'],
    });
  });

  it('parses only snapshot fields and discards extra credentials', () => {
    const snapshot = parseRoleSessionSnapshot(
      JSON.stringify({
        version: 1,
        name: 'reader',
        prompt: 'review',
        model: 'model',
        skills: ['builtin-review'],
        allowedTools: ['read'],
        apiKey: 'secret',
      })
    );
    expect(snapshot).toEqual({
      version: 1,
      name: 'reader',
      prompt: 'review',
      model: 'model',
      skills: ['builtin-review'],
      allowedTools: ['read'],
    });
  });

  it.each([
    'null',
    '[]',
    '{}',
    '{',
    JSON.stringify({ version: 2, name: 'a', prompt: '', model: '', skills: [] }),
    JSON.stringify({ version: 1, name: 'a', prompt: '', model: '', skills: [1] }),
    JSON.stringify({
      version: 1,
      name: 'a',
      prompt: '',
      model: '',
      skills: [],
      allowedTools: null,
    }),
  ])('rejects invalid or unsupported snapshots: %s', (json) => {
    expect(() => parseRoleSessionSnapshot(json)).toThrow();
  });

  it.each(['coding', 'mcp', 'plugin', 'extension', 'sdk-extension'])(
    'requires both grants for %s tools',
    (source) => {
      const tools = [{ name: 'read' }, { name: 'bash' }, { name: 'other' }];
      expect(filterRoleSessionTools(tools, source, ['read', 'bash'], ['read', 'other'])).toEqual([
        { name: 'read' },
      ]);
      expect(filterRoleSessionTools(tools, source, undefined, ['read'])).toEqual([]);
      expect(filterRoleSessionTools(tools, source, ['read'], undefined)).toEqual([]);
      expect(filterRoleSessionTools(tools, source, [], ['read'])).toEqual([]);
    }
  );

  it('isolates cached sessions by role snapshot', () => {
    const snapshot = createRoleSessionSnapshot({
      name: 'reader',
      prompt: 'review',
      model: '',
      allowedTools: ['read'],
    });
    expect(buildPiSessionRuntimeSignature({ roleSnapshot: snapshot })).not.toBe(
      buildPiSessionRuntimeSignature({})
    );
    expect(buildPiSessionRuntimeSignature({ roleSnapshot: snapshot })).not.toBe(
      buildPiSessionRuntimeSignature({ roleSnapshot: { ...snapshot, allowedTools: [] } })
    );
  });

  it('loads only the selected source-qualified skill', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'role-skills-'));
    try {
      for (const source of ['builtin', 'global']) {
        fs.mkdirSync(path.join(root, source, 'review'), { recursive: true });
        fs.writeFileSync(path.join(root, source, 'review', 'SKILL.md'), 'skill');
      }
      const roots = {
        builtin: path.join(root, 'builtin'),
        global: path.join(root, 'global'),
        project: [],
      };
      expect(resolveRoleSkillPaths(['builtin-review', 'global-../review'], roots)).toEqual([
        fs.realpathSync(path.join(root, 'builtin', 'review', 'SKILL.md')),
      ]);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it('rejects unknown sources and does not conflate case-sensitive identities', () => {
    expect(filterRoleSessionTools([{ name: 'read' }], 'unknown', ['read'], ['read'])).toEqual([]);
    expect(filterRoleSessionTools([{ name: 'read' }], 'coding', ['Read'], ['read'])).toEqual([]);
  });
});
