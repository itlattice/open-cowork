import type { ProviderModelInfo, ProviderType } from '../../renderer/types';
import {
  normalizeAnthropicBaseUrl,
  normalizeOpenAICompatibleBaseUrl,
  shouldUseAnthropicAuthToken,
} from './auth-utils';
import { isLoopbackBaseUrl } from '../../shared/network/loopback';
import { listOllamaModels } from './ollama-api';

export async function listProviderModels(input: {
  provider: ProviderType;
  apiKey: string;
  baseUrl?: string;
  customProtocol?: 'openai' | 'anthropic' | 'gemini';
}): Promise<ProviderModelInfo[]> {
  if (input.provider === 'ollama') return listOllamaModels(input);
  if (
    input.provider === 'custom' &&
    !['openai', 'anthropic', 'gemini'].includes(input.customProtocol ?? '')
  ) {
    throw new Error('Model discovery for custom providers requires a valid protocol.');
  }
  const protocol =
    input.provider === 'custom'
      ? input.customProtocol
      : input.provider === 'anthropic'
        ? 'anthropic'
        : input.provider === 'gemini'
          ? 'gemini'
          : 'openai';
  if (!['openai', 'openrouter', 'anthropic', 'gemini', 'custom'].includes(input.provider)) {
    throw new Error('Model discovery is not supported for this provider.');
  }
  const defaults = {
    openai: 'https://api.openai.com/v1',
    openrouter: 'https://openrouter.ai/api/v1',
    anthropic: 'https://api.anthropic.com',
    gemini: 'https://generativelanguage.googleapis.com',
  };
  if (input.provider === 'custom' && !input.baseUrl?.trim()) {
    throw new Error('A base URL is required for custom model discovery.');
  }
  const rawBase = input.baseUrl?.trim() || defaults[input.provider as keyof typeof defaults];
  const base =
    protocol === 'openai'
      ? normalizeOpenAICompatibleBaseUrl(rawBase)!
      : protocol === 'anthropic'
        ? normalizeAnthropicBaseUrl(rawBase)!
        : rawBase.replace(/\/+$/, '');
  let url: URL;
  try {
    url = new URL(base);
    if (
      !['http:', 'https:'].includes(url.protocol) ||
      url.username ||
      url.password ||
      url.search ||
      url.hash
    )
      throw new Error();
  } catch {
    throw new Error('Invalid model discovery base URL.');
  }
  const key = input.apiKey?.trim();
  if (!key && !(input.provider === 'custom' && isLoopbackBaseUrl(base))) {
    throw new Error('An API key is required for model discovery.');
  }
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (protocol === 'anthropic') {
    if (
      key &&
      shouldUseAnthropicAuthToken({
        provider: input.provider,
        customProtocol: input.customProtocol,
        apiKey: key,
      })
    )
      headers.Authorization = `Bearer ${key}`;
    else if (key) headers['x-api-key'] = key;
    headers['anthropic-version'] = '2023-06-01';
  } else if (protocol === 'gemini') {
    if (key) headers['x-goog-api-key'] = key;
  } else if (key) headers.Authorization = `Bearer ${key}`;
  const path = url.pathname.replace(/\/+$/, '');
  url.pathname =
    protocol === 'anthropic'
      ? `${path}/v1/models`
      : protocol === 'gemini'
        ? `${path}${/\/v1(?:beta)?$/i.test(path) ? '' : '/v1beta'}/models`
        : `${path}/models`;
  const models: ProviderModelInfo[] = [];
  const seen = new Set<string>();
  const tokens = new Set<string>();
  for (let page = 0; page < 100; page++) {
    let response: Response;
    try {
      response = await fetch(url.toString(), {
        headers,
        redirect: 'error',
        signal: AbortSignal.timeout(8000),
      });
    } catch {
      throw new Error('Model discovery failed: network error, redirect, or timeout.');
    }
    if (!response.ok) throw new Error(`Model discovery failed: HTTP ${response.status}.`);
    let data: {
      models?: unknown;
      data?: unknown;
      nextPageToken?: unknown;
      has_more?: unknown;
      last_id?: unknown;
    } | null;
    try {
      data = await response.json();
    } catch {
      throw new Error('Model discovery returned invalid JSON.');
    }
    const entries = protocol === 'gemini' ? data?.models : data?.data;
    if (!Array.isArray(entries)) throw new Error('Model discovery returned an invalid response.');
    for (const item of entries) {
      const rawId = protocol === 'gemini' ? item?.name : item?.id;
      const id =
        typeof rawId === 'string'
          ? (protocol === 'gemini' ? rawId.replace(/^models\//, '') : rawId).trim()
          : '';
      if (!id || seen.has(id)) continue;
      seen.add(id);
      const display = protocol === 'gemini' ? item.displayName : item.display_name;
      models.push({
        id,
        name: typeof display === 'string' && display.trim() ? display.trim() : id,
      });
    }
    const next =
      protocol === 'gemini'
        ? data?.nextPageToken
        : protocol === 'anthropic' && data?.has_more
          ? data.last_id
          : undefined;
    if (!next) return models;
    if (typeof next !== 'string' || tokens.has(next))
      throw new Error('Model discovery returned invalid pagination.');
    tokens.add(next);
    url.searchParams.set(protocol === 'gemini' ? 'pageToken' : 'after_id', next);
  }
  throw new Error('Model discovery exceeded the pagination limit.');
}
