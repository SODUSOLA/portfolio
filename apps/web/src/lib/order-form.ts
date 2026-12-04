import {
  ORDER_LABELS,
  createOrderSchema,
  type CreateOrderInput,
  type OrderIdeaType,
  type OrderProductKind,
  type OrderStack,
  type OrderTimeline,
} from '@portfolio/shared';

/**
 * The thinking behind the Kitchen order ticket form, with no React in it so it is easy to test:
 * what the visitor has typed (`OrderDraft`), whether it is valid, the "Your order" summary, and
 * which pose the avatar is in.
 *
 * Validation is NOT written again here: it runs the same `createOrderSchema` the API uses, so
 * the form and the API can never disagree about what a good order is.
 */

export interface OrderDraft {
  name: string;
  email: string;
  /** '' = not chosen yet. */
  ideaType: OrderIdeaType | '';
  problem: string;
  productKind: OrderProductKind | '';
  stack: OrderStack[];
  timeline: OrderTimeline | '';
  message: string;
  /** Honeypot: real visitors never see it, so it stays ''. */
  website: string;
}

export const emptyDraft = (): OrderDraft => ({
  name: '',
  email: '',
  ideaType: '',
  problem: '',
  productKind: '',
  stack: [],
  timeline: '',
  message: '',
  website: '',
});

/** True once the visitor has typed or picked anything (the honeypot doesn't count). */
export function hasInput(draft: OrderDraft): boolean {
  return (
    draft.name !== '' ||
    draft.email !== '' ||
    draft.ideaType !== '' ||
    draft.problem !== '' ||
    draft.productKind !== '' ||
    draft.stack.length > 0 ||
    draft.timeline !== '' ||
    draft.message !== ''
  );
}

// ---------- validation ----------

export type OrderField =
  'name' | 'email' | 'ideaType' | 'problem' | 'productKind' | 'stack' | 'timeline' | 'message';
export type OrderErrors = Partial<Record<OrderField, string>>;

/** The order of the fields on the form: the first error in this order gets the focus. */
export const FIELD_ORDER: OrderField[] = [
  'name',
  'email',
  'ideaType',
  'problem',
  'productKind',
  'stack',
  'timeline',
  'message',
];

const CHOICE_FIELDS: OrderField[] = ['ideaType', 'productKind', 'timeline'];
const REQUIRED_TEXT_FIELDS: OrderField[] = ['name', 'email', 'problem'];

/** What the API would be sent (everything but the CAPTCHA token, which the form adds). */
export type ValidOrder = Omit<CreateOrderInput, 'turnstileToken'>;

export type Validation = { ok: true; value: ValidOrder } | { ok: false; errors: OrderErrors };

/** Check a draft with the API's own rules. On success, `value` is the cleaned (trimmed) order. */
export function validateDraft(draft: OrderDraft): Validation {
  const result = createOrderSchema.safeParse({ ...draft, turnstileToken: 'form' });
  if (result.success) {
    const { turnstileToken: _token, ...value } = result.data;
    return { ok: true, value };
  }

  const errors: OrderErrors = {};
  for (const issue of result.error.issues) {
    const field = issue.path[0] as OrderField | undefined;
    if (!field || !FIELD_ORDER.includes(field) || errors[field]) continue;
    if (CHOICE_FIELDS.includes(field) && draft[field] === '') {
      errors[field] = 'Pick one';
    } else if (REQUIRED_TEXT_FIELDS.includes(field) && String(draft[field]).trim() === '') {
      errors[field] = 'Required';
    } else {
      errors[field] = issue.message;
    }
  }
  return { ok: false, errors };
}

// ---------- the stack picker ----------

/**
 * Tick or untick one stack. "No preference" stands alone: picking it clears the rest, and picking
 * anything else clears it (the API rejects the mix, so the form never builds it).
 */
export function toggleStack(stack: OrderStack[], item: OrderStack): OrderStack[] {
  if (stack.includes(item)) return stack.filter((existing) => existing !== item);
  if (item === 'no_preference') return ['no_preference'];
  return [...stack.filter((existing) => existing !== 'no_preference'), item];
}

// ---------- "Your order: ..." ----------

export const SUMMARY_PLACEHOLDER = 'Not picked yet';

/** The ticket summary shown before submitting: what the visitor has chosen so far, in words. */
export function summaryRows(draft: OrderDraft): { label: string; value: string }[] {
  const stack =
    draft.stack.length > 0
      ? draft.stack.map((item) => ORDER_LABELS.stack[item]).join(', ')
      : 'No stack chosen';
  return [
    {
      label: 'Idea',
      value: draft.ideaType ? ORDER_LABELS.ideaType[draft.ideaType] : SUMMARY_PLACEHOLDER,
    },
    { label: 'Problem', value: draft.problem.trim() || SUMMARY_PLACEHOLDER },
    {
      label: 'Kind of project',
      value: draft.productKind ? ORDER_LABELS.productKind[draft.productKind] : SUMMARY_PLACEHOLDER,
    },
    { label: 'Stack', value: stack },
    {
      label: 'Timeline',
      value: draft.timeline ? ORDER_LABELS.timeline[draft.timeline] : SUMMARY_PLACEHOLDER,
    },
  ];
}

// ---------- the avatar ----------

export const AVATAR_STATES = ['idle', 'chopping', 'stirring', 'serving'] as const;
export type AvatarState = (typeof AVATAR_STATES)[number];

export type FormStatus = 'idle' | 'sending' | 'sent' | 'error';

/**
 * Amendment 3 §E: idle by default, chopping while the visitor fills the form, stirring while the
 * order is being sent, serving once it has been received. After a failed send the visitor is back
 * to editing, so the avatar goes back to chopping (or idle if the form was emptied).
 */
export function avatarState(status: FormStatus, draftHasInput: boolean): AvatarState {
  if (status === 'sending') return 'stirring';
  if (status === 'sent') return 'serving';
  return draftHasInput ? 'chopping' : 'idle';
}
