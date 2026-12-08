import { useEffect, useRef, useState, type FormEvent } from 'react';
import { cardClass, FieldError, inputClass, primaryButtonClass } from './AdminUi';
import { AdminApiError, errorMessage } from './api';
import {
  createTask,
  deleteTaskImage,
  listAllShares,
  removeTaskTemplate,
  setTaskTemplate,
  updateTask,
  uploadTaskImage,
} from './task-api';
import {
  charCount,
  checkTaskImage,
  emptyTaskForm,
  taskToForm,
  validateTaskForm,
  type TaskFormErrors,
  type TaskFormValues,
} from './task-form';
import { Button } from '~/components/ui/Button';
import { Input } from '~/components/ui/Input';
import { Label } from '~/components/ui/Label';
import { TASK_IMAGE_MIMES, TASK_LIMITS } from '~/lib/classroom/tasks';
import type { AdminShareSummary, AdminTask, TaskImage } from '~/lib/classroom/types';
import { t, useT } from '~/lib/i18n';
import { classNames } from '~/utils/classNames';

interface PendingImage {
  key: string;
  file: File;
  preview: string;
}

let pendingKey = 0;

/* Start template change on save (FR-19): a share id to copy, or null to remove. */
type TemplateChoice = { shareId: string; title: string } | null | undefined;

type SharesState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; shares: AdminShareSummary[] };

function createPreview(file: File): string {
  return typeof URL.createObjectURL === 'function' ? URL.createObjectURL(file) : '';
}

function revokePreview(url: string) {
  if (url && typeof URL.revokeObjectURL === 'function') {
    URL.revokeObjectURL(url);
  }
}

/**
 * Create or edit one task (FR-17): title, multi-line text, start flag and up
 * to 3 images. Images are checked in the browser (size, real type) and again
 * on the server; server errors are shown as they come (German).
 */
export function TaskForm({
  roomId,
  task,
  onSaved,
  onCancel,
}: {
  roomId: string;
  task?: AdminTask;
  onSaved: () => void;
  onCancel: () => void;
}) {
  const tr = useT();
  const [values, setValues] = useState<TaskFormValues>(() => (task ? taskToForm(task) : emptyTaskForm()));
  const [errors, setErrors] = useState<TaskFormErrors>({});
  const [formError, setFormError] = useState<string>();
  const [busy, setBusy] = useState(false);

  /* The task as saved so far: set after a create, so a retry after an image error does not create it twice. */
  const [saved, setSaved] = useState<AdminTask | undefined>(task);
  const [images, setImages] = useState<TaskImage[]>(task?.images ?? []);
  const [removed, setRemoved] = useState<string[]>([]);
  const [pending, setPending] = useState<PendingImage[]>([]);
  const [templateChoice, setTemplateChoice] = useState<TemplateChoice>(undefined);
  const [shares, setShares] = useState<SharesState>({ status: 'idle' });
  const fileInput = useRef<HTMLInputElement>(null);
  const pendingRef = useRef(pending);
  pendingRef.current = pending;

  useEffect(() => () => pendingRef.current.forEach((entry) => revokePreview(entry.preview)), []);

  const imageCount = images.length + pending.length;
  const canAddImage = imageCount < TASK_LIMITS.imagesPerTask;

  function update<K extends keyof TaskFormValues>(key: K, value: TaskFormValues[K]) {
    setValues((current) => ({ ...current, [key]: value }));
    setErrors((current) => ({ ...current, [key]: undefined }));
  }

  async function addFiles(files: File[]) {
    setErrors((current) => ({ ...current, images: undefined }));

    let free = TASK_LIMITS.imagesPerTask - imageCount;

    const accepted: PendingImage[] = [];

    let message: string | undefined;

    for (const file of files) {
      if (free <= 0) {
        message = t('A task can have at most {count} images.', { count: TASK_LIMITS.imagesPerTask });
        break;
      }

      const check = await checkTaskImage(file);

      if (!check.ok) {
        message = `${file.name}: ${check.message}`;
        continue;
      }

      accepted.push({ key: `new-${++pendingKey}`, file, preview: createPreview(file) });
      free--;
    }

    if (accepted.length > 0) {
      setPending((current) => [...current, ...accepted]);
    }

    if (message) {
      setErrors((current) => ({ ...current, images: message }));
    }
  }

  /* The share list is loaded only when the leader wants to pick a template. */
  async function loadShares() {
    setShares({ status: 'loading' });

    try {
      setShares({ status: 'ready', shares: await listAllShares() });
    } catch (error) {
      setShares({ status: 'error', message: errorMessage(error) });
    }
  }

  function removeExisting(image: TaskImage) {
    setImages((current) => current.filter((entry) => entry.id !== image.id));
    setRemoved((current) => [...current, image.id]);
  }

  function removePending(key: string) {
    setPending((current) => {
      const entry = current.find((item) => item.key === key);

      if (entry) {
        revokePreview(entry.preview);
      }

      return current.filter((item) => item.key !== key);
    });
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setFormError(undefined);

    const found = validateTaskForm(values);

    if (found.title || found.body) {
      setErrors((current) => ({ ...current, ...found }));
      return;
    }

    setBusy(true);

    const input = { title: values.title.trim(), body: values.body, startReleased: values.startReleased };

    let current = saved;

    /*
     * "Released at start" releases the task right away. With new images it is
     * switched on only after they are saved, so nobody sees it without them.
     */
    const deferStart =
      input.startReleased && (pending.length > 0 || Boolean(templateChoice)) && !current?.startReleased;

    try {
      if (!current) {
        current = await createTask(roomId, deferStart ? { ...input, startReleased: false } : input);
        setSaved(current);
      } else {
        const before = taskToForm(current);
        const patch: Partial<typeof input> = {};

        if (input.title !== before.title) {
          patch.title = input.title;
        }

        if (input.body !== before.body) {
          patch.body = input.body;
        }

        if (input.startReleased !== before.startReleased && !deferStart) {
          patch.startReleased = input.startReleased;
        }

        if (Object.keys(patch).length > 0) {
          current = await updateTask(current.id, patch);
          setSaved(current);
        }
      }
    } catch (error) {
      setBusy(false);

      if (error instanceof AdminApiError && (error.field === 'title' || error.field === 'body')) {
        setErrors((state) => ({ ...state, [error.field as 'title' | 'body']: error.message }));
      } else {
        setFormError(errorMessage(error));
      }

      return;
    }

    try {
      for (const imageId of removed) {
        await deleteTaskImage(imageId);
        setRemoved((state) => state.filter((id) => id !== imageId));
      }

      for (const entry of pending) {
        const image = await uploadTaskImage(current.id, entry.file);
        revokePreview(entry.preview);
        setPending((state) => state.filter((item) => item.key !== entry.key));
        setImages((state) => [...state, image]);
      }
    } catch (error) {
      setBusy(false);
      setErrors((state) => ({ ...state, images: errorMessage(error) }));
      setFormError(t('The task is saved, but not all images. Check the images and save again.'));

      return;
    }

    if (templateChoice !== undefined) {
      try {
        current = templateChoice
          ? await setTaskTemplate(current.id, templateChoice.shareId)
          : await removeTaskTemplate(current.id);
        setSaved(current);
        setTemplateChoice(undefined);
      } catch (error) {
        setBusy(false);
        setFormError(`${t('The task is saved, but not the start template.')} ${errorMessage(error)}`);

        return;
      }
    }

    if (deferStart) {
      try {
        setSaved(await updateTask(current.id, { startReleased: true }));
      } catch (error) {
        setBusy(false);
        setFormError(errorMessage(error));

        return;
      }
    }

    setBusy(false);
    onSaved();
  }

  const titleLength = charCount(values.title.trim());
  const bodyLength = charCount(values.body.replace(/\r\n?/g, '\n').trim());

  return (
    <form
      noValidate
      onSubmit={(event) => void submit(event)}
      className={classNames(cardClass, 'flex flex-col gap-4 p-4')}
      aria-label={saved ? tr('Edit task') : tr('New task')}
    >
      <h2 className="text-base font-semibold">{saved ? tr('Edit task') : tr('New task')}</h2>

      <div>
        <div className="mb-1.5 flex items-baseline justify-between gap-2">
          <Label htmlFor="task-title">{tr('Title')}</Label>
          <span className="text-xs text-bolt-elements-textTertiary">
            {titleLength}/{TASK_LIMITS.titleMaxChars}
          </span>
        </div>
        <Input
          id="task-title"
          value={values.title}
          onChange={(event) => update('title', event.target.value)}
          aria-invalid={Boolean(errors.title) || undefined}
          aria-describedby={errors.title ? 'task-title-error' : undefined}
          className={inputClass}
        />
        <FieldError id="task-title-error" message={errors.title} />
      </div>

      <div>
        <div className="mb-1.5 flex items-baseline justify-between gap-2">
          <Label htmlFor="task-body">{tr('Task text')}</Label>
          <span className="text-xs text-bolt-elements-textTertiary">
            {bodyLength}/{TASK_LIMITS.bodyMaxChars}
          </span>
        </div>
        <textarea
          id="task-body"
          value={values.body}
          rows={8}
          onChange={(event) => update('body', event.target.value)}
          aria-invalid={Boolean(errors.body) || undefined}
          aria-describedby={errors.body ? 'task-body-error' : undefined}
          className={classNames(
            inputClass,
            'w-full resize-y rounded-md border px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bolt-elements-ring',
          )}
        />
        <FieldError id="task-body-error" message={errors.body} />
      </div>

      <div>
        <div className="mb-1.5 flex items-baseline justify-between gap-2">
          <span className="text-sm font-medium">{tr('Images')}</span>
          <span className="text-xs text-bolt-elements-textTertiary">
            {tr('PNG, JPG or WebP, max. 3 MB each, up to 3')}
          </span>
        </div>
        <ul className="flex flex-wrap gap-3" aria-label={tr('Images')}>
          {images.map((image, index) => (
            <ImageTile
              key={image.id}
              src={image.url}
              label={tr('Image {number}', { number: index + 1 })}
              onRemove={() => removeExisting(image)}
              disabled={busy}
            />
          ))}
          {pending.map((entry, index) => (
            <ImageTile
              key={entry.key}
              src={entry.preview}
              label={tr('Image {number}', { number: images.length + index + 1 })}
              onRemove={() => removePending(entry.key)}
              disabled={busy}
            />
          ))}
          {canAddImage && (
            <li>
              <button
                type="button"
                onClick={() => fileInput.current?.click()}
                disabled={busy}
                className="flex h-24 w-24 flex-col items-center justify-center gap-1 rounded-md border border-dashed border-bolt-elements-borderColor text-xs text-bolt-elements-textSecondary hover:bg-bolt-elements-background-depth-3 disabled:opacity-60"
              >
                <span className="i-ph:image-square text-xl" aria-hidden="true" />
                {tr('Add image')}
              </button>
            </li>
          )}
        </ul>
        <input
          ref={fileInput}
          type="file"
          accept={TASK_IMAGE_MIMES.join(',')}
          multiple
          hidden
          data-testid="task-image-input"
          onChange={(event) => {
            const files = Array.from(event.target.files ?? []);
            event.target.value = '';
            void addFiles(files);
          }}
        />
        <FieldError id="task-images-error" message={errors.images} />
      </div>

      <TemplateField
        current={templateChoice === undefined ? (saved?.template ?? null) : templateChoice}
        changed={templateChoice !== undefined}
        chosenShareId={templateChoice?.shareId ?? ''}
        shares={shares}
        disabled={busy}
        onLoad={() => void loadShares()}
        onChoose={(share) => setTemplateChoice(share ? { shareId: share.id, title: share.title } : undefined)}
        onRemove={() => setTemplateChoice(saved?.template ? null : undefined)}
      />

      <label className="flex items-start gap-2 text-sm">
        <input
          type="checkbox"
          className="mt-0.5"
          checked={values.startReleased}
          onChange={(event) => update('startReleased', event.target.checked)}
        />
        <span>
          {tr('Released at start')}
          <span className="block text-xs text-bolt-elements-textSecondary">
            {tr('Visible as soon as people join. Also applies to copies of this room.')}
          </span>
        </span>
      </label>

      {formError && (
        <p role="alert" className="rounded-md border border-red-500/30 bg-red-500/5 px-3 py-2 text-sm text-red-500">
          {formError}
        </p>
      )}

      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="outline" onClick={onCancel} disabled={busy}>
          {tr('Cancel')}
        </Button>
        <Button type="submit" disabled={busy} className={primaryButtonClass}>
          {busy && <span className="i-svg-spinners:90-ring-with-bg mr-2" aria-hidden="true" />}
          {tr('Save')}
        </Button>
      </div>
    </form>
  );
}

function ImageTile({
  src,
  label,
  onRemove,
  disabled,
}: {
  src: string;
  label: string;
  onRemove: () => void;
  disabled: boolean;
}) {
  const tr = useT();

  return (
    <li className="relative h-24 w-24 overflow-hidden rounded-md border border-bolt-elements-borderColor bg-bolt-elements-background-depth-3">
      {src && <img src={src} alt={label} className="h-full w-full object-cover" />}
      <button
        type="button"
        onClick={onRemove}
        disabled={disabled}
        aria-label={tr('Remove {name}', { name: label })}
        className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-black/60 text-white hover:bg-black/80"
      >
        <span className="i-ph:x text-sm" aria-hidden="true" />
      </button>
    </li>
  );
}

/**
 * Start template (FR-19): pick a shared project of any room; its files are
 * copied into the task on save. Shows the current template and removes it.
 */
function TemplateField({
  current,
  changed,
  chosenShareId,
  shares,
  disabled,
  onLoad,
  onChoose,
  onRemove,
}: {
  current: { title: string } | null;
  changed: boolean;

  /** Share picked but not saved yet; '' for none. */
  chosenShareId: string;
  shares: SharesState;
  disabled: boolean;
  onLoad: () => void;
  onChoose: (share: AdminShareSummary | undefined) => void;
  onRemove: () => void;
}) {
  const tr = useT();
  const rooms = new Map<string, { name: string; shares: AdminShareSummary[] }>();

  if (shares.status === 'ready') {
    for (const share of shares.shares) {
      const room = rooms.get(share.roomId) ?? { name: share.roomName, shares: [] };
      room.shares.push(share);
      rooms.set(share.roomId, room);
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <span className="text-sm font-medium">{tr('Start template')}</span>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span data-testid="task-template-current" className="text-bolt-elements-textSecondary">
          {current ? current.title : tr('No template')}
          {changed && ` (${tr('applied when you save')})`}
        </span>
        {current && (
          <Button type="button" size="sm" variant="outline" onClick={onRemove} disabled={disabled}>
            {tr('Remove template')}
          </Button>
        )}
        {shares.status === 'idle' && (
          <Button type="button" size="sm" variant="outline" onClick={onLoad} disabled={disabled}>
            {current ? tr('Replace template') : tr('Choose template')}
          </Button>
        )}
      </div>
      {shares.status === 'loading' && (
        <p role="status" className="text-xs text-bolt-elements-textSecondary">
          {tr('Loading…')}
        </p>
      )}
      {shares.status === 'error' && <FieldError id="task-template-error" message={shares.message} />}
      {shares.status === 'ready' &&
        (shares.shares.length === 0 ? (
          <p className="text-xs text-bolt-elements-textSecondary">
            {tr('No shared projects yet. Share a project in a room first.')}
          </p>
        ) : (
          <select
            aria-label={tr('Shared project as template')}
            value={chosenShareId}
            disabled={disabled}
            onChange={(event) => onChoose(shares.shares.find((share) => share.id === event.target.value))}
            className={classNames(inputClass, 'h-9 rounded-md border px-2 text-sm')}
          >
            <option value="">{tr('Choose a shared project')}</option>
            {[...rooms].map(([roomId, room]) => (
              <optgroup key={roomId} label={room.name}>
                {room.shares.map((share) => (
                  <option key={share.id} value={share.id}>
                    {share.authorName ? `${share.title} (${share.authorName})` : share.title}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        ))}
      <p className="text-xs text-bolt-elements-textSecondary">
        {tr('The files are copied into the task. Participants start with them and save AI costs.')}
      </p>
    </div>
  );
}
