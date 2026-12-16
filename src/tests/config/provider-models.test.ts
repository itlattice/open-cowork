import { afterEach, describe, expect, it, vi } from 'vitest';
import { listProviderModels } from '../../main/config/provider-models';

afterEach(() => vi.unstubAllGlobals());

describe('provider model discovery', () => {
  it('uses OpenAI compatible paths and bearer authentication', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response(JSON.stringify({ data: [{ id: 'a' }, { id: 'a' }] })));
    vi.stubGlobal('fetch', fetchMock);
    expect(
      await listProviderModels({
        provider: 'openrouter',
        apiKey: 'secret',
        baseUrl: 'https://openrouter.ai',
      })
    ).toEqual([{ id: 'a', name: 'a' }]);
    expect(fetchMock.mock.calls[0][0]).toBe('https://openrouter.ai/api/v1/models');
    expect(fetchMock.mock.calls[0][1]).toMatchObject({
      headers: { Authorization: 'Bearer secret' },
      redirect: 'error',
    });
  });
  it('uses Anthropic authentication and paginates', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ data: [{ id: 'a', display_name: 'A' }], has_more: true, last_id: 'a' })
        )
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ data: [{ id: 'b' }], has_more: false }))
      );
    vi.stubGlobal('fetch', fetchMock);
    expect(
      await listProviderModels({
        provider: 'anthropic',
        apiKey: 'sk-key',
        baseUrl: 'https://api.anthropic.com/v1',
      })
    ).toEqual([
      { id: 'a', name: 'A' },
      { id: 'b', name: 'b' },
    ]);
    expect(fetchMock.mock.calls[0][0]).toBe('https://api.anthropic.com/v1/models');
    expect(fetchMock.mock.calls[0][1].headers).toMatchObject({
      'x-api-key': 'sk-key',
      'anthropic-version': '2023-06-01',
    });
    expect(fetchMock.mock.calls[1][0]).toContain('after_id=a');
  });
  it('uses Gemini authentication and paginates', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            models: [{ name: 'models/gemini-a', displayName: 'Gemini A' }],
            nextPageToken: 'next',
          })
        )
      )
      .mockResolvedValueOnce(new Response(JSON.stringify({ models: [] })));
    vi.stubGlobal('fetch', fetchMock);
    expect(await listProviderModels({ provider: 'gemini', apiKey: 'secret' })).toEqual([
      { id: 'gemini-a', name: 'Gemini A' },
    ]);
    expect(fetchMock.mock.calls[0][0]).toBe(
      'https://generativelanguage.googleapis.com/v1beta/models'
    );
    expect(fetchMock.mock.calls[0][1].headers['x-goog-api-key']).toBe('secret');
    expect(fetchMock.mock.calls[1][0]).toContain('pageToken=next');
  });
  it('reports errors without leaking response or credentials', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('secret', { status: 401 })));
    await expect(listProviderModels({ provider: 'openai', apiKey: 'secret' })).rejects.toThrow(
      'HTTP 401'
    );
    await expect(listProviderModels({ provider: 'custom', apiKey: 'secret' })).rejects.toThrow(
      'requires a valid protocol'
    );
    await expect(
      listProviderModels({
        provider: 'openai',
        apiKey: 'secret',
        baseUrl: 'https://user:secret@example.com',
      })
    ).rejects.toThrow('Invalid');
  });
  it.each(['openai', 'anthropic', 'gemini'] as const)(
    'discovers custom %s models using explicit protocol',
    async (customProtocol) => {
      const fetchMock = vi
        .fn()
        .mockResolvedValue(
          new Response(JSON.stringify(customProtocol === 'gemini' ? { models: [] } : { data: [] }))
        );
      vi.stubGlobal('fetch', fetchMock);
      await listProviderModels({
        provider: 'custom',
        customProtocol,
        baseUrl: 'https://example.com',
        apiKey: 'secret',
      });
      expect(fetchMock.mock.calls[0][0]).toBe(
        `https://example.com${customProtocol === 'openai' ? '/models' : customProtocol === 'anthropic' ? '/v1/models' : '/v1beta/models'}`
      );
      expect(fetchMock.mock.calls[0][1]).toMatchObject({
        redirect: 'error',
        headers:
          customProtocol === 'openai'
            ? { Authorization: 'Bearer secret' }
            : customProtocol === 'anthropic'
              ? { 'x-api-key': 'secret' }
              : { 'x-goog-api-key': 'secret' },
      });
    }
  );
  it('requires custom base URL and permits keyless loopback', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ data: [] })));
    vi.stubGlobal('fetch', fetchMock);
    await expect(
      listProviderModels({ provider: 'custom', customProtocol: 'openai', apiKey: 'secret' })
    ).rejects.toThrow('base URL');
    await listProviderModels({
      provider: 'custom',
      customProtocol: 'openai',
      baseUrl: 'http://localhost:8080/v1',
      apiKey: '',
    });
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBeUndefined();
  });
  it('reports network failures without leaking details', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('secret')));
    await expect(listProviderModels({ provider: 'openai', apiKey: 'secret' })).rejects.toThrow(
      'network error, redirect, or timeout'
    );
  });
});
