import { useEffect, useState } from 'react';
import { Pencil, Plus, Save, Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAppStore } from '../../store';
import { DEFAULT_SUBAGENT_CONFIG, type SubagentPreset } from '../../../shared/subagent-config';
import type { Skill } from '../../types';

const fieldClass = 'w-full px-3 py-2 rounded-lg bg-background border border-border text-sm';

export function SettingsSubagents() {
  const { t } = useTranslation();
  const appConfig = useAppStore((state) => state.appConfig);
  const setAppConfig = useAppStore((state) => state.setAppConfig);
  const [draft, setDraft] = useState(() =>
    structuredClone(appConfig?.subagent ?? DEFAULT_SUBAGENT_CONFIG)
  );
  const [skills, setSkills] = useState<Skill[]>([]);
  const [skillsError, setSkillsError] = useState(false);
  const [editing, setEditing] = useState<{ index: number; entry: SubagentPreset } | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  useEffect(() => {
    setDraft(structuredClone(appConfig?.subagent ?? DEFAULT_SUBAGENT_CONFIG));
  }, [appConfig?.subagent]);
  useEffect(() => {
    let active = true;
    window.electronAPI.skills
      .getAll()
      .then((result) => {
        if (active) setSkills(result.filter((skill) => skill.enabled && skill.type !== 'mcp'));
      })
      .catch(() => {
        if (active) setSkillsError(true);
      });
    return () => {
      active = false;
    };
  }, []);
  const concurrencyValid =
    Number.isInteger(draft.maxConcurrent) && draft.maxConcurrent >= 1 && draft.maxConcurrent <= 8;
  const names = draft.presets.map((entry) => entry.name.trim());
  const valid =
    names.every(Boolean) &&
    new Set(names).size === names.length &&
    draft.presets.every((entry) => entry.prompt.trim());
  const models = appConfig?.profiles?.[appConfig.activeProfileKey]?.supportedModels ?? [];
  const modelsValid = [draft.model, ...draft.presets.map((entry) => entry.model)].every(
    (model) => !model || models.includes(model)
  );
  function updatePreset(updates: Partial<SubagentPreset>) {
    setEditing((current) => current && { ...current, entry: { ...current.entry, ...updates } });
  }
  async function save() {
    setBusy(true);
    setStatus('');
    try {
      const result = await window.electronAPI.config.save({
        subagent: {
          ...draft,
          presets: draft.presets.map((entry) => ({
            ...entry,
            allowedTools: entry.allowedTools?.map((name) => name.trim()).filter(Boolean),
          })),
        },
      });
      setAppConfig(result.config);
      setStatus(t('subagentSettings.saved'));
    } catch (error) {
      setStatus(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  }
  const modelSelect = (value: string, onChange: (value: string) => void, label: string) => (
    <select
      aria-label={label}
      className={fieldClass}
      value={value}
      onChange={(event) => onChange(event.target.value)}
    >
      <option value="">{t('subagentSettings.inheritModel')}</option>
      {value && !models.includes(value) && (
        <option value={value} disabled>
          {value} — {t('subagentSettings.invalidModel')}
        </option>
      )}
      {models.map((model) => (
        <option key={model} value={model}>
          {model}
        </option>
      ))}
    </select>
  );
  return (
    <div className="space-y-5">
      {appConfig?.subagentConfigError && (
        <p role="alert" className="text-sm text-error break-words">
          {t('subagentSettings.invalidConfig', { error: appConfig.subagentConfigError })}
        </p>
      )}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <label className="space-y-1 text-sm">
          <span>{t('subagentSettings.model')}</span>
          {modelSelect(
            draft.model,
            (model) => setDraft({ ...draft, model }),
            t('subagentSettings.model')
          )}
        </label>
        <label className="space-y-1 text-sm">
          <span>{t('subagentSettings.concurrency')}</span>
          <input
            aria-label={t('subagentSettings.concurrency')}
            type="number"
            min={1}
            max={8}
            step={1}
            aria-invalid={!concurrencyValid}
            aria-describedby={concurrencyValid ? undefined : 'subagent-concurrency-error'}
            className={fieldClass}
            value={Number.isNaN(draft.maxConcurrent) ? '' : draft.maxConcurrent}
            onChange={(event) => setDraft({ ...draft, maxConcurrent: event.target.valueAsNumber })}
          />
          {!concurrencyValid && (
            <span id="subagent-concurrency-error" role="alert" className="block text-xs text-error">
              {t('subagentSettings.concurrencyInvalid')}
            </span>
          )}
        </label>
        <label className="space-y-1 text-sm md:col-span-2">
          <span>{t('subagentSettings.defaultRole')}</span>
          <select
            className={fieldClass}
            value={draft.defaultAgent}
            onChange={(event) => setDraft({ ...draft, defaultAgent: event.target.value })}
          >
            <option value="">{t('subagentSettings.generalRole')}</option>
            {draft.presets.map((entry, index) => (
              <option key={index} value={entry.name}>
                {entry.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="border-t border-border pt-4 space-y-3">
        <div className="flex justify-between items-center">
          <h3 className="text-sm font-medium">{t('subagentSettings.roles')}</h3>
          <button
            type="button"
            className="p-2 rounded-lg hover:bg-surface-hover"
            aria-label={t('subagentSettings.add')}
            disabled={draft.presets.length >= 30}
            onClick={() => {
              let number = draft.presets.length + 1;
              while (draft.presets.some((entry) => entry.name === `agent-${number}`)) number++;
              setEditing({
                index: -1,
                entry: {
                  name: `agent-${number}`,
                  description: '',
                  prompt: '',
                  model: '',
                  skills: [],
                },
              });
            }}
          >
            <Plus className="w-4 h-4" />
          </button>
        </div>
        {skillsError && (
          <p role="alert" className="text-sm text-error">
            {t('subagentSettings.skillsLoadError')}
          </p>
        )}
        {!modelsValid && (
          <p role="alert" className="text-sm text-error">
            {t('subagentSettings.invalidModel')}
          </p>
        )}
        {!valid && (
          <p role="alert" className="text-sm text-error">
            {t('subagentSettings.invalidRows')}
          </p>
        )}
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left">
                <th>{t('subagentSettings.name')}</th>
                <th>{t('subagentSettings.instructions')}</th>
                <th>{t('subagentSettings.skills')}</th>
                <th>{t('subagentSettings.roleModel')}</th>
                <th>
                  <span className="sr-only">{t('subagentSettings.remove')}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {draft.presets.map((entry, index) => (
                <tr key={index} className="align-top border-t border-border">
                  <td className="p-2">{entry.name}</td>
                  <td className="p-2 whitespace-pre-wrap break-words">{entry.prompt}</td>
                  <td className="p-2">
                    {(entry.skills ?? [])
                      .map((id) => skills.find((skill) => skill.id === id)?.name ?? id)
                      .join(', ')}
                  </td>
                  <td className="p-2">
                    {entry.model || t('subagentSettings.inheritModel')}
                    {entry.model && !models.includes(entry.model) && (
                      <span className="text-error"> — {t('subagentSettings.invalidModel')}</span>
                    )}
                  </td>
                  <td className="p-1">
                    <button
                      type="button"
                      aria-label={`${t('subagentSettings.edit')} ${entry.name}`}
                      className="p-2"
                      onClick={() => setEditing({ index, entry: structuredClone(entry) })}
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      aria-label={`${t('subagentSettings.remove')} ${entry.name}`}
                      className="p-2 text-error"
                      onClick={() =>
                        setDraft({
                          ...draft,
                          defaultAgent: draft.defaultAgent === entry.name ? '' : draft.defaultAgent,
                          presets: draft.presets.filter((_, i) => i !== index),
                        })
                      }
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      {editing &&
        (() => {
          const entry = editing.entry;
          const entryValid =
            !!entry.name.trim() &&
            !!entry.prompt.trim() &&
            !draft.presets.some(
              (other, index) => index !== editing.index && other.name.trim() === entry.name.trim()
            ) &&
            (!entry.model || models.includes(entry.model));
          return (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
              <div
                role="dialog"
                aria-modal="true"
                aria-label={t('subagentSettings.edit')}
                className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-xl bg-background border border-border p-5 space-y-4"
              >
                <h3 className="font-medium">
                  {t(editing.index < 0 ? 'subagentSettings.add' : 'subagentSettings.edit')}
                </h3>
                <label className="block text-sm">
                  {t('subagentSettings.name')}
                  <input
                    className={fieldClass}
                    value={entry.name}
                    onChange={(event) => updatePreset({ name: event.target.value })}
                  />
                </label>
                <label className="block text-sm">
                  {t('subagentSettings.description')}
                  <input
                    className={fieldClass}
                    value={entry.description}
                    onChange={(event) => updatePreset({ description: event.target.value })}
                  />
                </label>
                <label className="block text-sm">
                  {t('subagentSettings.instructions')}
                  <textarea
                    className={fieldClass}
                    rows={5}
                    required
                    aria-invalid={!entry.prompt.trim()}
                    aria-describedby={
                      entry.prompt.trim() ? undefined : 'subagent-instructions-error'
                    }
                    value={entry.prompt}
                    onChange={(event) => updatePreset({ prompt: event.target.value })}
                  />
                  {!entry.prompt.trim() && (
                    <span
                      id="subagent-instructions-error"
                      role="alert"
                      className="block text-xs text-error"
                    >
                      {t('subagentSettings.instructionsRequired')}
                    </span>
                  )}
                </label>
                <label className="block text-sm">
                  {t('subagentSettings.skills')}
                  <select
                    multiple
                    className={fieldClass}
                    value={entry.skills ?? []}
                    onChange={(event) =>
                      updatePreset({
                        skills: Array.from(event.target.selectedOptions, (option) => option.value),
                      })
                    }
                  >
                    {skills.map((skill) => (
                      <option key={skill.id} value={skill.id}>
                        {skill.name}
                      </option>
                    ))}
                    {(entry.skills ?? [])
                      .filter((id) => !skills.some((skill) => skill.id === id))
                      .map((id) => (
                        <option key={id} value={id}>
                          {id}
                        </option>
                      ))}
                  </select>
                </label>
                <label className="block text-sm">
                  {t('subagentSettings.roleModel')}
                  {modelSelect(
                    entry.model,
                    (model) => updatePreset({ model }),
                    t('subagentSettings.roleModel')
                  )}
                </label>
                <details>
                  <summary>{t('subagentSettings.restrictTools')}</summary>
                  <label>
                    <input
                      type="checkbox"
                      checked={entry.allowedTools !== undefined}
                      onChange={(event) =>
                        updatePreset({ allowedTools: event.target.checked ? [] : undefined })
                      }
                    />{' '}
                    {t('subagentSettings.restrictTools')}
                  </label>
                  {entry.allowedTools !== undefined && (
                    <input
                      aria-label={t('subagentSettings.tools')}
                      className={fieldClass}
                      value={entry.allowedTools.join(',')}
                      onChange={(event) =>
                        updatePreset({ allowedTools: event.target.value.split(',') })
                      }
                    />
                  )}
                </details>
                {!entryValid && (
                  <p role="alert" className="text-error text-sm">
                    {entry.model && !models.includes(entry.model)
                      ? t('subagentSettings.invalidModel')
                      : t('subagentSettings.invalidRows')}
                  </p>
                )}
                <div className="flex justify-end gap-2">
                  <button type="button" onClick={() => setEditing(null)}>
                    {t('subagentSettings.cancel')}
                  </button>
                  <button
                    type="button"
                    disabled={!entryValid}
                    className="px-3 py-2 rounded-lg bg-accent text-white disabled:opacity-50"
                    onClick={() => {
                      const previous = draft.presets[editing.index];
                      setDraft({
                        ...draft,
                        defaultAgent:
                          previous && draft.defaultAgent === previous.name
                            ? entry.name
                            : draft.defaultAgent,
                        presets:
                          editing.index < 0
                            ? [...draft.presets, entry]
                            : draft.presets.map((item, index) =>
                                index === editing.index ? entry : item
                              ),
                      });
                      setEditing(null);
                    }}
                  >
                    {t('subagentSettings.save')}
                  </button>
                </div>
              </div>
            </div>
          );
        })()}
      {status && (
        <p role="status" className="text-sm break-words">
          {status}
        </p>
      )}
      <button
        disabled={busy || !concurrencyValid || !valid || !modelsValid}
        onClick={save}
        className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-accent text-white text-sm disabled:opacity-50"
      >
        <Save className="w-4 h-4" />
        {t('subagentSettings.save')}
      </button>
    </div>
  );
}
