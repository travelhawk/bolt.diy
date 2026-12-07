import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { cardClass, ErrorState, FieldError, inputClass, LoadingState, primaryButtonClass } from './AdminUi';
import { adminRequest, AdminApiError, errorMessage } from './api';
import {
  MAX_MODELS,
  validateRoomForm,
  type RoomFormErrors,
  type RoomFormField,
  type RoomFormValues,
} from './room-form';
import { Button } from '~/components/ui/Button';
import { Input } from '~/components/ui/Input';
import { Label } from '~/components/ui/Label';
import type { BackendModel, RoomModel } from '~/lib/classroom/types';
import { formatUsd, useT } from '~/lib/i18n';
import { classNames } from '~/utils/classNames';

/*
 * Create / edit / duplicate form for a room (FR-04). Client checks mirror the
 * server; server errors with a `field` are shown next to that field.
 */

const FIELD_ORDER: RoomFormField[] = [
  'name',
  'leader',
  'password',
  'budgetTotalUsd',
  'budgetPersonUsd',
  'models',
  'defaultModel',
  'endsAt',
];

const MODEL_LIST_LIMIT = 60;

type ModelsState =
  { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready'; models: BackendModel[] };

export interface RoomFormProps {
  mode: 'create' | 'edit';
  initial: RoomFormValues;
  submitLabel: string;
  onSubmit: (values: RoomFormValues) => Promise<void>;
  onCancel?: () => void;
}

export function useBackendModels() {
  const [state, setState] = useState<ModelsState>({ status: 'loading' });

  const load = useCallback(async (refresh = false) => {
    setState({ status: 'loading' });

    try {
      const data = await adminRequest<{ models: BackendModel[] }>(
        `/api/classroom/admin/models${refresh ? '?refresh=1' : ''}`,
      );
      setState({ status: 'ready', models: data.models });
    } catch (error) {
      setState({ status: 'error', message: errorMessage(error) });
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return { state, reload: () => void load(true) };
}

export function RoomForm({ mode, initial, submitLabel, onSubmit, onCancel }: RoomFormProps) {
  const tr = useT();
  const [values, setValues] = useState<RoomFormValues>(initial);
  const [errors, setErrors] = useState<RoomFormErrors>({});
  const [formError, setFormError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const backend = useBackendModels();

  const prices = useMemo(
    () => new Map(backend.state.status === 'ready' ? backend.state.models.map((model) => [model.id, model]) : []),
    [backend.state],
  );

  function update<K extends RoomFormField>(field: K, value: RoomFormValues[K]) {
    setValues((current) => ({ ...current, [field]: value }));
    setErrors((current) => (current[field] ? { ...current, [field]: undefined } : current));
  }

  function setModels(models: RoomModel[], defaultModel = values.defaultModel) {
    const nextDefault = models.some((model) => model.id === defaultModel) ? defaultModel : (models[0]?.id ?? '');
    setValues((current) => ({ ...current, models, defaultModel: nextDefault }));
    setErrors((current) => ({ ...current, models: undefined, defaultModel: undefined }));
  }

  function toggleModel(model: BackendModel) {
    if (values.models.some((entry) => entry.id === model.id)) {
      setModels(values.models.filter((entry) => entry.id !== model.id));
    } else if (values.models.length < MAX_MODELS) {
      setModels([...values.models, { id: model.id, label: model.name, description: '' }]);
    }
  }

  function focusField(field: RoomFormField) {
    const element = formRef.current?.querySelector<HTMLElement>(`[data-field="${field}"]`);
    element?.focus();
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setFormError(undefined);

    const found = validateRoomForm(values, {
      checkEndsAt: mode === 'create' || values.endsAt !== initial.endsAt,
      checkPassword: mode === 'create',
    });

    const first = FIELD_ORDER.find((field) => found[field]);

    if (first) {
      setErrors(found);
      focusField(first);

      return;
    }

    setBusy(true);

    try {
      await onSubmit(values);
    } catch (error) {
      const field = error instanceof AdminApiError ? (error.field as RoomFormField | undefined) : undefined;

      if (field && FIELD_ORDER.includes(field)) {
        setErrors({ [field]: errorMessage(error) });
        focusField(field);
      } else {
        setFormError(errorMessage(error));
      }
    } finally {
      setBusy(false);
    }
  }

  const fieldProps = (field: RoomFormField) => ({
    id: `room-${field}`,
    'data-field': field,
    'aria-invalid': errors[field] ? true : undefined,
    'aria-describedby': errors[field] ? `room-${field}-error` : undefined,
  });

  return (
    <form ref={formRef} onSubmit={submit} noValidate className="flex flex-col gap-6">
      <Section title={tr('Room')}>
        <Field label={tr('Name')} field="name" error={errors.name}>
          <Input
            {...fieldProps('name')}
            value={values.name}
            maxLength={80}
            placeholder={tr('e.g. Code Night December')}
            onChange={(event) => update('name', event.target.value)}
            className={inputClass}
          />
        </Field>
        <Field label={tr('Leader')} field="leader" error={errors.leader} hint={tr('Optional')}>
          <Input
            {...fieldProps('leader')}
            value={values.leader}
            maxLength={80}
            onChange={(event) => update('leader', event.target.value)}
            className={inputClass}
          />
        </Field>
        {mode === 'create' && (
          <Field
            label={tr('Password')}
            field="password"
            error={errors.password}
            hint={tr('Leave empty to generate one')}
          >
            <Input
              {...fieldProps('password')}
              value={values.password}
              maxLength={64}
              autoComplete="off"
              placeholder={tr('Generated automatically')}
              onChange={(event) => update('password', event.target.value)}
              className={inputClass}
            />
          </Field>
        )}
        <Field label={tr('End date')} field="endsAt" error={errors.endsAt}>
          <Input
            {...fieldProps('endsAt')}
            type="datetime-local"
            value={values.endsAt}
            onChange={(event) => update('endsAt', event.target.value)}
            className={inputClass}
          />
        </Field>
      </Section>

      <Section title={tr('Budget in $')}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={tr('Total budget')} field="budgetTotalUsd" error={errors.budgetTotalUsd}>
            <Input
              {...fieldProps('budgetTotalUsd')}
              inputMode="decimal"
              value={values.budgetTotalUsd}
              onChange={(event) => update('budgetTotalUsd', event.target.value)}
              className={inputClass}
            />
          </Field>
          <Field label={tr('Budget per person')} field="budgetPersonUsd" error={errors.budgetPersonUsd}>
            <Input
              {...fieldProps('budgetPersonUsd')}
              inputMode="decimal"
              value={values.budgetPersonUsd}
              onChange={(event) => update('budgetPersonUsd', event.target.value)}
              className={inputClass}
            />
          </Field>
        </div>
      </Section>

      <Section title={tr('Models')} description={tr('Choose 1 to 3 models. Participants only see these.')}>
        <SelectedModels
          models={values.models}
          defaultModel={values.defaultModel}
          prices={prices}
          onChange={(models) => setModels(models)}
          onDefault={(id) => update('defaultModel', id)}
        />
        <FieldError id="room-models-error" message={errors.models} />
        <FieldError id="room-defaultModel-error" message={errors.defaultModel} />
        <ModelPicker
          state={backend.state}
          onRetry={backend.reload}
          selected={values.models}
          onToggle={toggleModel}
          invalid={Boolean(errors.models)}
        />
      </Section>

      {formError && (
        <p role="alert" className="rounded-md border border-red-500/30 bg-red-500/5 px-3 py-2 text-sm text-red-500">
          {formError}
        </p>
      )}

      <div className="flex flex-wrap justify-end gap-2">
        {onCancel && (
          <Button type="button" variant="outline" onClick={onCancel} disabled={busy}>
            {tr('Cancel')}
          </Button>
        )}
        <Button type="submit" disabled={busy} className={primaryButtonClass}>
          {busy && <span className="i-svg-spinners:90-ring-with-bg mr-2" aria-hidden="true" />}
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}

function Section({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return (
    <section className={classNames(cardClass, 'flex flex-col gap-4 p-4')}>
      <div>
        <h2 className="text-base font-semibold">{title}</h2>
        {description && <p className="mt-0.5 text-sm text-bolt-elements-textSecondary">{description}</p>}
      </div>
      {children}
    </section>
  );
}

function Field({
  label,
  field,
  error,
  hint,
  children,
}: {
  label: string;
  field: RoomFormField;
  error?: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <div>
      <div className="mb-1.5 flex items-baseline justify-between gap-2">
        <Label htmlFor={`room-${field}`}>{label}</Label>
        {hint && <span className="text-xs text-bolt-elements-textTertiary">{hint}</span>}
      </div>
      {children}
      <FieldError id={`room-${field}-error`} message={error} />
    </div>
  );
}

function PriceText({ model }: { model?: BackendModel }) {
  const tr = useT();

  if (!model) {
    return null;
  }

  return (
    <span className="text-xs text-bolt-elements-textSecondary">
      {tr('In {input} · Out {output} per 1M tokens', {
        input: formatUsd(model.inputPerMTok),
        output: formatUsd(model.outputPerMTok),
      })}
    </span>
  );
}

function SelectedModels({
  models,
  defaultModel,
  prices,
  onChange,
  onDefault,
}: {
  models: RoomModel[];
  defaultModel: string;
  prices: Map<string, BackendModel>;
  onChange: (models: RoomModel[]) => void;
  onDefault: (id: string) => void;
}) {
  const tr = useT();

  if (models.length === 0) {
    return <p className="text-sm text-bolt-elements-textTertiary">{tr('No model chosen yet.')}</p>;
  }

  return (
    <ul className="flex flex-col gap-3" aria-label={tr('Chosen models')}>
      {models.map((model, index) => (
        <li key={model.id} className="rounded-md border border-bolt-elements-borderColor p-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="break-words text-sm font-medium">{model.label || model.id}</p>
              <p className="break-all text-xs text-bolt-elements-textTertiary">{model.id}</p>
              <PriceText model={prices.get(model.id)} />
            </div>
            <div className="flex items-center gap-3">
              <label className="flex cursor-pointer items-center gap-1.5 text-sm">
                <input
                  type="radio"
                  name="defaultModel"
                  data-field={index === 0 ? 'defaultModel' : undefined}
                  checked={defaultModel === model.id}
                  onChange={() => onDefault(model.id)}
                />
                {tr('Default')}
              </label>
              <button
                type="button"
                className="rounded p-1 text-bolt-elements-textSecondary hover:bg-bolt-elements-background-depth-3 hover:text-bolt-elements-textPrimary"
                aria-label={tr('Remove {model}', { model: model.label || model.id })}
                onClick={() => onChange(models.filter((entry) => entry.id !== model.id))}
              >
                <span className="i-ph:x" aria-hidden="true" />
              </button>
            </div>
          </div>
          <div className="mt-2">
            <Label htmlFor={`model-description-${index}`} className="text-xs text-bolt-elements-textSecondary">
              {tr('Short description for participants')}
            </Label>
            <Input
              id={`model-description-${index}`}
              value={model.description}
              maxLength={80}
              placeholder={tr('e.g. fast and cheap')}
              onChange={(event) =>
                onChange(
                  models.map((entry) =>
                    entry.id === model.id ? { ...entry, description: event.target.value } : entry,
                  ),
                )
              }
              className={classNames(inputClass, 'mt-1 h-9')}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}

function ModelPicker({
  state,
  onRetry,
  selected,
  onToggle,
  invalid,
}: {
  state: ModelsState;
  onRetry: () => void;
  selected: RoomModel[];
  onToggle: (model: BackendModel) => void;
  invalid: boolean;
}) {
  const tr = useT();
  const [query, setQuery] = useState('');

  const matches = useMemo(() => {
    if (state.status !== 'ready') {
      return [];
    }

    const needle = query.trim().toLowerCase();

    return needle
      ? state.models.filter(
          (model) => model.id.toLowerCase().includes(needle) || model.name.toLowerCase().includes(needle),
        )
      : state.models;
  }, [state, query]);

  if (state.status === 'loading') {
    return <LoadingState label={tr('Loading models…')} />;
  }

  if (state.status === 'error') {
    return <ErrorState message={state.message} onRetry={onRetry} />;
  }

  const full = selected.length >= MAX_MODELS;

  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor="model-search">{tr('Add model')}</Label>
      <Input
        id="model-search"
        data-field="models"
        type="search"
        value={query}
        placeholder={tr('Search models')}
        onChange={(event) => setQuery(event.target.value)}
        aria-invalid={invalid || undefined}
        className={inputClass}
      />
      {full && <p className="text-xs text-bolt-elements-textSecondary">{tr('3 models chosen. Remove one to swap.')}</p>}
      {matches.length === 0 ? (
        <p className="py-3 text-sm text-bolt-elements-textTertiary">{tr('No model found.')}</p>
      ) : (
        <ul
          className="max-h-72 overflow-y-auto rounded-md border border-bolt-elements-borderColor"
          aria-label={tr('Available models')}
        >
          {matches.slice(0, MODEL_LIST_LIMIT).map((model) => {
            const checked = selected.some((entry) => entry.id === model.id);

            return (
              <li key={model.id} className="border-b border-bolt-elements-borderColor last:border-b-0">
                <label
                  className={classNames(
                    'flex cursor-pointer items-start gap-3 px-3 py-2 text-sm hover:bg-bolt-elements-background-depth-3',
                    !checked && full ? 'cursor-not-allowed opacity-50' : '',
                  )}
                >
                  <input
                    type="checkbox"
                    className="mt-1"
                    checked={checked}
                    disabled={!checked && full}
                    onChange={() => onToggle(model)}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block break-words">{model.name}</span>
                    <span className="block break-all text-xs text-bolt-elements-textTertiary">{model.id}</span>
                    <PriceText model={model} />
                  </span>
                </label>
              </li>
            );
          })}
        </ul>
      )}
      {matches.length > MODEL_LIST_LIMIT && (
        <p className="text-xs text-bolt-elements-textTertiary">
          {tr('{count} more. Narrow the search.', { count: matches.length - MODEL_LIST_LIMIT })}
        </p>
      )}
    </div>
  );
}
