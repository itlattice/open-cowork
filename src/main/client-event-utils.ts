import type { ClientEvent } from '../renderer/types';
import type { AppConfig } from './config/config-store';

export function withStartModel(config: AppConfig, model?: string): AppConfig {
  if (model === undefined) return config;
  const selected = model.trim();
  const profiles = {
    ...config.profiles,
    [config.activeProfileKey]: { ...config.profiles[config.activeProfileKey]!, model: selected },
  };
  return {
    ...config,
    model: selected,
    profiles,
    configSets: config.configSets.map((set) =>
      set.id === config.activeConfigSetId
        ? {
            ...set,
            provider: config.provider,
            customProtocol: config.customProtocol!,
            activeProfileKey: config.activeProfileKey,
            profiles,
          }
        : set
    ),
  };
}

// Fail closed until role snapshots are enforced across every tool registration path.
export function assertRoleSessionAvailable(event: ClientEvent): void {
  if (
    event.type === 'session.start' &&
    Object.prototype.hasOwnProperty.call(event.payload, 'agentName')
  ) {
    throw new Error(
      'Independent agent sessions are not available: tool permissions cannot yet be enforced safely.'
    );
  }
}

/** Restrict role tools to the intersection of the preset and the parent permissions. */
export function filterRoleTools<T extends { name: string }>(
  tools: T[],
  presetAllowed: readonly string[] | undefined,
  parentAllowed: readonly string[]
): T[] {
  const parent = new Set(parentAllowed.map((name) => name.toLowerCase()));
  const preset = presetAllowed && new Set(presetAllowed.map((name) => name.toLowerCase()));
  return tools.filter(
    (tool) =>
      parent.has(tool.name.toLowerCase()) && (!preset || preset.has(tool.name.toLowerCase()))
  );
}

export function eventRequiresSessionManager(event: ClientEvent): boolean {
  switch (event.type) {
    case 'session.start':
    case 'session.continue':
    case 'session.bindModelConfig':
    case 'session.setModel':
    case 'session.stop':
    case 'session.delete':
    case 'session.rename':
    case 'session.batchDelete':
    case 'session.list':
    case 'session.getMessages':
    case 'session.getTraceSteps':
    case 'session.compact':
    case 'session.getContextUsage':
    case 'permission.response':
      return true;
    default:
      return false;
  }
}
