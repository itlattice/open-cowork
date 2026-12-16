import { expect, it } from 'vitest';
import { withStartModel } from '../../main/client-event-utils';
import type { AppConfig } from '../../main/config/config-store';

it('projects the selected model without changing the saved configuration', () => {
  const profiles = { openai: { model: '', apiKey: 'key' } };
  const config = {
    provider: 'openai',
    activeProfileKey: 'openai',
    activeConfigSetId: 'one',
    model: '',
    profiles,
    configSets: [{ id: 'one', profiles }],
  } as unknown as AppConfig;
  const result = withStartModel(config, ' selected ');
  expect(result.model).toBe('selected');
  expect(result.profiles.openai?.model).toBe('selected');
  expect(result.configSets[0].profiles.openai?.model).toBe('selected');
  expect(config.profiles.openai?.model).toBe('');
  expect(withStartModel(config)).toBe(config);
});
