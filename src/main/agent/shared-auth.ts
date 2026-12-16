import { AuthStorage, ModelRegistry } from '@mariozechner/pi-coding-agent';

// Runtime overrides belong to a session, not the process. Each instance can
// still use the SDK's normal file-backed OAuth and environment fallbacks.
export function createRunAuthStorage(): AuthStorage {
  return AuthStorage.create();
}

export { AuthStorage, ModelRegistry };
