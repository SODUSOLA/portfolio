import { describe, expect, it } from 'vitest';
import {
  FIELD_ORDER,
  SUMMARY_PLACEHOLDER,
  avatarState,
  emptyDraft,
  hasInput,
  summaryRows,
  toggleStack,
  validateDraft,
  type OrderDraft,
} from './order-form';

const filled = (overrides: Partial<OrderDraft> = {}): OrderDraft => ({
  ...emptyDraft(),
  name: 'Ada Lovelace',
  email: 'ada@example.com',
  ideaType: 'api_backend',
  problem: 'Our invoices are reconciled by hand every month.',
  productKind: 'improve_existing',
  stack: ['typescript_node'],
  timeline: '1_3_months',
  ...overrides,
});

describe('validateDraft', () => {
  it('accepts a complete order and hands back the cleaned values (no CAPTCHA token)', () => {
    const result = validateDraft(filled({ name: '  Ada  ', message: '  hi  ' }));
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.name).toBe('Ada');
      expect(result.value.message).toBe('hi');
      expect('turnstileToken' in result.value).toBe(false);
    }
  });

  it('accepts an order with no stack and no message', () => {
    expect(validateDraft(filled({ stack: [], message: '' })).ok).toBe(true);
  });

  it('says "Required" for empty text fields and "Pick one" for empty choices', () => {
    const result = validateDraft(emptyDraft());
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors).toEqual({
        name: 'Required',
        email: 'Required',
        ideaType: 'Pick one',
        problem: 'Required',
        productKind: 'Pick one',
        timeline: 'Pick one',
      });
    }
  });

  it('uses the same limits as the API, in plain words', () => {
    const errors = (draft: OrderDraft) => {
      const result = validateDraft(draft);
      return result.ok ? {} : result.errors;
    };
    expect(errors(filled({ name: 'A' })).name).toBe('Must be at least 2 characters');
    expect(errors(filled({ email: 'nope' })).email).toBe('Enter a valid email address');
    expect(errors(filled({ problem: 'too short' })).problem).toBe('Must be at least 10 characters');
    expect(errors(filled({ problem: 'x'.repeat(301) })).problem).toBe(
      'Must be at most 300 characters',
    );
    expect(errors(filled({ message: 'x'.repeat(1001) })).message).toBe(
      'Must be at most 1000 characters',
    );
  });

  it('treats a whitespace-only required field as empty', () => {
    const result = validateDraft(filled({ name: '   ' }));
    expect(!result.ok && result.errors.name).toBe('Required');
  });

  it('reports "no preference" mixed with real stacks', () => {
    const result = validateDraft(filled({ stack: ['no_preference', 'python'] }));
    expect(!result.ok && result.errors.stack).toMatch(/No preference/);
  });

  it('only ever reports fields that are on the form', () => {
    const result = validateDraft(emptyDraft());
    if (!result.ok) {
      for (const field of Object.keys(result.errors)) expect(FIELD_ORDER).toContain(field);
    }
  });
});

describe('toggleStack', () => {
  it('adds and removes a stack', () => {
    expect(toggleStack([], 'python')).toEqual(['python']);
    expect(toggleStack(['python', 'java'], 'python')).toEqual(['java']);
  });

  it('"no preference" clears the rest, and any real pick clears it', () => {
    expect(toggleStack(['python', 'java'], 'no_preference')).toEqual(['no_preference']);
    expect(toggleStack(['no_preference'], 'python')).toEqual(['python']);
    expect(toggleStack(['no_preference'], 'no_preference')).toEqual([]);
  });

  it('never mutates what it was given', () => {
    const before = ['python' as const];
    toggleStack(before, 'java');
    expect(before).toEqual(['python']);
  });
});

describe('summaryRows ("Your order: ...")', () => {
  it('shows placeholders before anything is picked', () => {
    const rows = summaryRows(emptyDraft());
    expect(rows.map((r) => r.label)).toEqual([
      'Idea',
      'Problem',
      'Kind of project',
      'Stack',
      'Timeline',
    ]);
    expect(rows.find((r) => r.label === 'Idea')!.value).toBe(SUMMARY_PLACEHOLDER);
    expect(rows.find((r) => r.label === 'Stack')!.value).toBe('No stack chosen');
  });

  it('describes the choices in words, never as codes', () => {
    const rows = summaryRows(filled({ stack: ['typescript_node', 'postgres'] }));
    const text = rows.map((r) => r.value).join(' | ');
    expect(text).toContain('An API or backend');
    expect(text).toContain('Improving something that already exists');
    expect(text).toContain('TypeScript / Node.js, PostgreSQL');
    expect(text).toContain('In one to three months');
    expect(text).not.toMatch(/_/);
  });
});

describe('hasInput', () => {
  it('is false for a fresh form and for the honeypot alone, true once anything is entered', () => {
    expect(hasInput(emptyDraft())).toBe(false);
    expect(hasInput({ ...emptyDraft(), website: 'bot' })).toBe(false);
    expect(hasInput({ ...emptyDraft(), name: 'A' })).toBe(true);
    expect(hasInput({ ...emptyDraft(), stack: ['java'] })).toBe(true);
    expect(hasInput({ ...emptyDraft(), timeline: 'asap' })).toBe(true);
  });
});

describe('avatarState (Amendment 3 §E)', () => {
  it('is idle by default and chopping while the visitor fills the form', () => {
    expect(avatarState('idle', false)).toBe('idle');
    expect(avatarState('idle', true)).toBe('chopping');
  });

  it('stirs while sending and serves once received, whatever is in the form', () => {
    expect(avatarState('sending', true)).toBe('stirring');
    expect(avatarState('sending', false)).toBe('stirring');
    expect(avatarState('sent', false)).toBe('serving');
    expect(avatarState('sent', true)).toBe('serving');
  });

  it('goes back to chopping after a failed send (the visitor is editing again)', () => {
    expect(avatarState('error', true)).toBe('chopping');
    expect(avatarState('error', false)).toBe('idle');
  });
});
