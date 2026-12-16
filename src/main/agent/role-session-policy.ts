import fs from 'node:fs';
import path from 'node:path';

/** Resolve only explicitly selected source-qualified skills, rejecting symlink escapes. */
export function resolveRoleSkillPaths(
  ids: readonly string[],
  roots: { builtin: string; global: string; project: string[] }
): string[] {
  const selected = new Set<string>();
  for (const id of ids) {
    const match = /^(builtin|global|project)-([^\\/]+)$/.exec(id);
    if (!match || match[2] === '.' || match[2] === '..') continue;
    const candidates =
      match[1] === 'project' ? roots.project : [roots[match[1] as 'builtin' | 'global']];
    for (const root of candidates) {
      if (!root) continue;
      try {
        const realRoot = fs.realpathSync(root);
        const skill = fs.realpathSync(path.join(root, match[2], 'SKILL.md'));
        const relative = path.relative(realRoot, skill);
        if (
          relative &&
          !relative.startsWith(`..${path.sep}`) &&
          relative !== '..' &&
          !path.isAbsolute(relative) &&
          fs.statSync(skill).isFile()
        )
          selected.add(skill);
      } catch {
        /* Missing or inaccessible skills are unavailable. */
      }
    }
  }
  return [...selected];
}

/** Internal, credential-free role configuration captured at session creation. */
export interface RoleSessionSnapshot {
  version: 1;
  name: string;
  prompt: string;
  model: string;
  skills: string[];
  allowedTools?: string[];
}

/** Copy mutable configuration so subsequent preset edits cannot alter a session. */
export function createRoleSessionSnapshot(role: {
  name: string;
  prompt: string;
  model: string;
  skills?: readonly string[];
  allowedTools?: readonly string[];
}): RoleSessionSnapshot {
  return {
    version: 1,
    name: role.name,
    prompt: role.prompt,
    model: role.model,
    skills: [...(role.skills ?? [])],
    ...(role.allowedTools === undefined ? {} : { allowedTools: [...role.allowedTools] }),
  };
}

export type RoleToolSource = 'coding' | 'mcp' | 'plugin' | 'extension' | 'sdk-extension';

/**
 * Filter before registration. Both independently supplied allowlists must grant
 * the exact tool name. Missing lists and unrecognised sources fail closed.
 * This is not a replacement for the existing runtime permission checks.
 */
export function filterRoleSessionTools<T extends { name: string }>(
  tools: readonly T[],
  source: RoleToolSource | string,
  roleAllowed: readonly string[] | undefined,
  userAllowed: readonly string[] | undefined
): T[] {
  if (!['coding', 'mcp', 'plugin', 'extension', 'sdk-extension'].includes(source)) return [];
  if (!roleAllowed || !userAllowed) return [];
  const role = new Set(roleAllowed);
  const user = new Set(userAllowed);
  return tools.filter((tool) => role.has(tool.name) && user.has(tool.name));
}
