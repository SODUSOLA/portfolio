'use client';

import {
  ORDER_IDEA_TYPES,
  ORDER_LABELS,
  ORDER_MESSAGE_MAX,
  ORDER_NAME_MAX,
  ORDER_PRODUCT_KINDS,
  ORDER_PROBLEM_MAX,
  ORDER_STACKS,
  ORDER_TIMELINES,
} from '@portfolio/shared';
import { useCallback, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { DEV_TOKEN, TURNSTILE_ENABLED, Turnstile } from '@/components/mobile/Turnstile';
import { SubmitError, postOrder } from '@/lib/api-client';
import {
  FIELD_ORDER,
  avatarState,
  emptyDraft,
  hasInput,
  summaryRows,
  toggleStack,
  validateDraft,
  type AvatarState,
  type FormStatus,
  type OrderDraft,
  type OrderErrors,
  type OrderField,
} from '@/lib/order-form';

/**
 * The Kitchen order ticket (Amendment 3 §D): the visitor picks "ingredients" for an idea, sees
 * their order summed up, and places it. One component for both views; `variant` only swaps the
 * colours (the board's dark palette, or the simple view's warm one). The checks come from
 * `lib/order-form.ts`, which runs the same rules as the API.
 *
 * Every control has a label, every error is tied to its field (`aria-describedby`), the first
 * error gets the focus when the form is sent, and the choices are native radio buttons and
 * checkboxes, so the whole form works from the keyboard.
 */

type Variant = 'canvas' | 'simple';

const THEME: Record<
  Variant,
  {
    root: string;
    field: string;
    fieldError: string;
    muted: string;
    error: string;
    chip: string;
    ticket: string;
    button: string;
    success: string;
  }
> = {
  canvas: {
    // `nodrag nopan nowheel` + `data-no-zoom` (set below): typing and clicking here must never drag
    // the frame, pan the board or fly the camera.
    root: 'nodrag nopan nowheel text-cv-ink',
    field:
      'mt-1 w-full rounded-lg border-2 border-cv-line bg-cv-bg px-3 py-2 text-cv-ink placeholder:text-cv-muted',
    fieldError: '!border-cv-accent',
    muted: 'text-cv-muted',
    error: 'font-bold text-cv-accent',
    chip: 'border-cv-line bg-cv-bg hover:bg-cv-frame has-[:checked]:border-cv-accent has-[:checked]:bg-cv-accent has-[:checked]:text-cv-note-ink',
    ticket: 'rounded-xl border-2 border-dashed border-cv-line bg-cv-bg p-4',
    button: 'bg-cv-accent text-cv-note-ink',
    success: 'bg-cv-mint text-cv-note-ink',
  },
  simple: {
    root: 'text-ink',
    field:
      'mt-1 w-full rounded-lg border-2 border-ink bg-page px-3 py-2 text-ink placeholder:text-muted',
    fieldError: '!border-accent',
    muted: 'text-muted',
    error: 'font-bold text-accent',
    chip: 'border-ink bg-page hover:bg-surface has-[:checked]:bg-accent has-[:checked]:text-accent-ink',
    ticket: 'rounded-xl border-2 border-dashed border-ink bg-surface p-4',
    button: 'card bg-accent text-accent-ink',
    success: 'card bg-sticker-mint text-sticker-ink',
  },
};

const REPLY_PROMISE = "I'll reply within 24 hours.";

interface ChoiceGroupProps<T extends string> {
  field: OrderField;
  legend: string;
  hint?: string;
  type: 'radio' | 'checkbox';
  options: readonly T[];
  labels: Record<T, string>;
  selected: T[];
  onToggle: (value: T) => void;
  error?: string;
  errorId: string;
  idPrefix: string;
  theme: (typeof THEME)[Variant];
}

/** A set of pill-shaped choices built from native radio buttons or checkboxes. */
function ChoiceGroup<T extends string>({
  field,
  legend,
  hint,
  type,
  options,
  labels,
  selected,
  onToggle,
  error,
  errorId,
  idPrefix,
  theme,
}: ChoiceGroupProps<T>) {
  return (
    <fieldset data-field={field} aria-describedby={error ? errorId : undefined} className="min-w-0">
      <legend className="font-semibold">
        {legend}
        {hint && <span className={`ml-2 text-sm font-normal ${theme.muted}`}>{hint}</span>}
      </legend>
      <div className="mt-2 flex flex-wrap gap-2">
        {options.map((option) => (
          <label
            key={option}
            className={`cursor-pointer rounded-full border-2 px-4 py-1.5 text-sm font-semibold has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 ${theme.chip}`}
          >
            <input
              type={type}
              // Radios share one name so the browser gives them arrow-key navigation.
              name={`${idPrefix}-${field}`}
              value={option}
              checked={selected.includes(option)}
              onChange={() => onToggle(option)}
              aria-invalid={error ? true : undefined}
              className="sr-only"
            />
            {labels[option]}
          </label>
        ))}
      </div>
      {error && (
        <p id={errorId} className={`mt-1 text-sm ${theme.error}`}>
          {error}
        </p>
      )}
    </fieldset>
  );
}

export function OrderTicket({
  variant,
  submit = postOrder,
  renderAvatar,
}: {
  variant: Variant;
  submit?: typeof postOrder;
  /**
   * Where the avatar goes. It is told the pose to strike (`idle`, `chopping`, `stirring` or
   * `serving`), worked out from the form's state.
   */
  renderAvatar?: (state: AvatarState) => ReactNode;
}) {
  const theme = THEME[variant];
  const id = useId();
  const formRef = useRef<HTMLFormElement>(null);

  const [draft, setDraft] = useState<OrderDraft>(emptyDraft);
  const [touched, setTouched] = useState<ReadonlySet<OrderField>>(new Set());
  const [submitted, setSubmitted] = useState(false);
  const [status, setStatus] = useState<FormStatus>('idle');
  const [serverError, setServerError] = useState('');
  const [token, setToken] = useState<string | null>(null);
  const [resetKey, setResetKey] = useState(0);

  const onToken = useCallback((next: string | null) => setToken(next), []);
  const turnstileToken = TURNSTILE_ENABLED ? token : DEV_TOKEN;

  const validation = validateDraft(draft);
  const allErrors: OrderErrors = validation.ok ? {} : validation.errors;
  // A field's error shows once the visitor has left it, or has tried to send the form.
  const errorFor = (field: OrderField) =>
    submitted || touched.has(field) ? allErrors[field] : undefined;

  const update = <K extends keyof OrderDraft>(key: K, value: OrderDraft[K]) =>
    setDraft((current) => ({ ...current, [key]: value }));
  const touch = (field: OrderField) =>
    setTouched((current) => (current.has(field) ? current : new Set(current).add(field)));

  const errorId = (field: OrderField) => `${id}-${field}-error`;
  const textProps = (field: OrderField) => ({
    id: `${id}-${field}`,
    'data-field': field,
    'aria-invalid': errorFor(field) ? true : undefined,
    'aria-describedby': errorFor(field) ? errorId(field) : undefined,
    onBlur: () => touch(field),
    className: `${theme.field} ${errorFor(field) ? theme.fieldError : ''}`,
  });
  const fieldError = (field: OrderField) =>
    errorFor(field) && (
      <p id={errorId(field)} className={`mt-1 text-sm ${theme.error}`}>
        {errorFor(field)}
      </p>
    );

  /** Put the cursor on the first control that has a problem (so keyboard users land on it). */
  function focusFirstError(errors: OrderErrors) {
    const first = FIELD_ORDER.find((field) => errors[field]);
    const target = first && formRef.current?.querySelector<HTMLElement>(`[data-field="${first}"]`);
    if (!target) return;
    (target.matches('fieldset') ? target.querySelector<HTMLElement>('input') : target)?.focus();
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (status === 'sending') return;

    setSubmitted(true);
    if (!validation.ok) {
      focusFirstError(validation.errors);
      return;
    }
    if (!turnstileToken) return;

    setStatus('sending');
    setServerError('');
    try {
      // Send the cleaned values (trimmed, text normalised), exactly as the API will check them.
      await submit({ ...validation.value, turnstileToken });
      setStatus('sent');
      setDraft(emptyDraft());
      setTouched(new Set());
      setSubmitted(false);
    } catch (caught) {
      // The form keeps everything the visitor typed, so "Place order" is the retry.
      setStatus('error');
      setServerError(
        caught instanceof SubmitError ? caught.message : 'Something went wrong. Please try again.',
      );
    } finally {
      // A Turnstile token can be used once, so always get a fresh one.
      setToken(null);
      setResetKey((key) => key + 1);
    }
  }

  const avatar = avatarState(status, hasInput(draft));
  const rows = summaryRows(draft);
  const choiceProps = { idPrefix: id, theme };

  return (
    <div
      className={`flex flex-col gap-4 ${theme.root}`}
      data-avatar-state={avatar}
      {...(variant === 'canvas' ? { 'data-no-zoom': true } : {})}
    >
      {renderAvatar?.(avatar)}

      {/* Always on the page, so the received message is announced when it appears. */}
      <div aria-live="polite" data-testid="order-status">
        {status === 'sent' && (
          <p className={`rounded-xl p-4 text-lg font-bold ${theme.success}`}>
            Order received. {REPLY_PROMISE}
          </p>
        )}
      </div>

      {status !== 'sent' && (
        <form ref={formRef} onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label htmlFor={`${id}-name`} className="font-semibold">
                Your name
              </label>
              <input
                {...textProps('name')}
                name="name"
                autoComplete="name"
                aria-required="true"
                maxLength={ORDER_NAME_MAX}
                value={draft.name}
                onChange={(event) => update('name', event.target.value)}
              />
              {fieldError('name')}
            </div>
            <div>
              <label htmlFor={`${id}-email`} className="font-semibold">
                Your email
              </label>
              <input
                {...textProps('email')}
                name="email"
                type="email"
                autoComplete="email"
                aria-required="true"
                value={draft.email}
                onChange={(event) => update('email', event.target.value)}
              />
              {fieldError('email')}
            </div>
          </div>

          <ChoiceGroup
            {...choiceProps}
            field="ideaType"
            legend="What are you cooking up?"
            type="radio"
            options={ORDER_IDEA_TYPES}
            labels={ORDER_LABELS.ideaType}
            selected={draft.ideaType ? [draft.ideaType] : []}
            onToggle={(value) => {
              update('ideaType', value);
              touch('ideaType');
            }}
            error={errorFor('ideaType')}
            errorId={errorId('ideaType')}
          />

          <div>
            <label htmlFor={`${id}-problem`} className="font-semibold">
              What problem are you solving?
            </label>
            <textarea
              {...textProps('problem')}
              name="problem"
              rows={3}
              aria-required="true"
              maxLength={ORDER_PROBLEM_MAX}
              value={draft.problem}
              onChange={(event) => update('problem', event.target.value)}
            />
            <div className="flex justify-between gap-2">
              <div>{fieldError('problem')}</div>
              <span className={`text-sm ${theme.muted}`}>
                {draft.problem.length}/{ORDER_PROBLEM_MAX}
              </span>
            </div>
          </div>

          <ChoiceGroup
            {...choiceProps}
            field="productKind"
            legend="What kind of project is it?"
            type="radio"
            options={ORDER_PRODUCT_KINDS}
            labels={ORDER_LABELS.productKind}
            selected={draft.productKind ? [draft.productKind] : []}
            onToggle={(value) => {
              update('productKind', value);
              touch('productKind');
            }}
            error={errorFor('productKind')}
            errorId={errorId('productKind')}
          />

          <ChoiceGroup
            {...choiceProps}
            field="stack"
            legend="Any stack in mind?"
            hint="optional"
            type="checkbox"
            options={ORDER_STACKS}
            labels={ORDER_LABELS.stack}
            selected={draft.stack}
            onToggle={(value) => {
              update('stack', toggleStack(draft.stack, value));
              touch('stack');
            }}
            error={errorFor('stack')}
            errorId={errorId('stack')}
          />

          <ChoiceGroup
            {...choiceProps}
            field="timeline"
            legend="When do you need it?"
            type="radio"
            options={ORDER_TIMELINES}
            labels={ORDER_LABELS.timeline}
            selected={draft.timeline ? [draft.timeline] : []}
            onToggle={(value) => {
              update('timeline', value);
              touch('timeline');
            }}
            error={errorFor('timeline')}
            errorId={errorId('timeline')}
          />

          <div>
            <label htmlFor={`${id}-message`} className="font-semibold">
              Anything else?
              <span className={`ml-2 text-sm font-normal ${theme.muted}`}>optional</span>
            </label>
            <textarea
              {...textProps('message')}
              name="message"
              rows={2}
              maxLength={ORDER_MESSAGE_MAX}
              value={draft.message}
              onChange={(event) => update('message', event.target.value)}
            />
            <div className="flex justify-between gap-2">
              <div>{fieldError('message')}</div>
              <span className={`text-sm ${theme.muted}`}>
                {draft.message.length}/{ORDER_MESSAGE_MAX}
              </span>
            </div>
          </div>

          {/* The order ticket: what the visitor has picked so far, in words. */}
          <section aria-labelledby={`${id}-ticket`} className={theme.ticket}>
            <h3 id={`${id}-ticket`} className="text-lg font-extrabold">
              Your order
            </h3>
            <dl className="mt-2 grid grid-cols-[max-content_1fr] gap-x-4 gap-y-1 text-sm">
              {rows.map((row) => (
                <div key={row.label} className="contents">
                  <dt className={`font-semibold ${theme.muted}`}>{row.label}</dt>
                  <dd className="min-w-0 break-words">{row.value}</dd>
                </div>
              ))}
            </dl>
          </section>

          {/* Honeypot: hidden from people AND from assistive tech, but bots fill every input. */}
          <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
            <label>
              Leave this field empty
              <input
                name="website"
                tabIndex={-1}
                autoComplete="off"
                value={draft.website}
                onChange={(event) => update('website', event.target.value)}
              />
            </label>
          </div>

          <Turnstile onToken={onToken} resetKey={resetKey} />

          {status === 'error' && (
            <p role="alert" className={theme.error}>
              {serverError}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-4">
            <button
              type="submit"
              disabled={!turnstileToken || status === 'sending'}
              aria-describedby={`${id}-promise`}
              className={`rounded-xl px-6 py-2.5 font-bold disabled:opacity-60 ${theme.button}`}
            >
              {status === 'sending' ? 'Sending…' : 'Place order'}
            </button>
            <p id={`${id}-promise`} className={theme.muted}>
              {REPLY_PROMISE}
            </p>
          </div>
        </form>
      )}
    </div>
  );
}
