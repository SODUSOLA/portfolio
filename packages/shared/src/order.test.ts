import { describe, expect, it } from 'vitest';
import {
  ORDER_IDEA_TYPES,
  ORDER_PRODUCT_KINDS,
  ORDER_STACKS,
  ORDER_STATUSES,
  ORDER_TIMELINES,
  adminOrderUpdateSchema,
  adminOrdersQuerySchema,
  createOrderSchema,
  orderAdminEntrySchema,
  ORDER_LABELS,
} from './order.js';

const valid = {
  name: 'Ada Lovelace',
  email: 'ada@example.com',
  ideaType: 'api_backend',
  problem: 'Our invoices are reconciled by hand every month.',
  productKind: 'improve_existing',
  stack: ['typescript_node', 'postgres'],
  timeline: '1_3_months',
  message: 'Happy to jump on a call.',
  turnstileToken: 'tok',
};

const parse = (overrides: Record<string, unknown>) =>
  createOrderSchema.safeParse({ ...valid, ...overrides });
const messageFor = (overrides: Record<string, unknown>, path: string) =>
  parse(overrides).error?.issues.find((issue) => issue.path[0] === path)?.message;

describe('createOrderSchema: a valid order', () => {
  it('is accepted, and the honeypot defaults to an empty string', () => {
    const parsed = createOrderSchema.parse(valid);
    expect(parsed.name).toBe('Ada Lovelace');
    expect(parsed.stack).toEqual(['typescript_node', 'postgres']);
    expect(parsed.website).toBe('');
  });

  it('accepts every documented choice', () => {
    for (const ideaType of ORDER_IDEA_TYPES) expect(parse({ ideaType }).success).toBe(true);
    for (const productKind of ORDER_PRODUCT_KINDS)
      expect(parse({ productKind }).success).toBe(true);
    for (const timeline of ORDER_TIMELINES) expect(parse({ timeline }).success).toBe(true);
    for (const stack of ORDER_STACKS) expect(parse({ stack: [stack] }).success).toBe(true);
  });

  it('lists the choices the spec names, exactly', () => {
    expect(ORDER_IDEA_TYPES).toEqual(['web_app', 'api_backend', 'data_ml', 'other']);
    expect(ORDER_TIMELINES).toEqual(['asap', '1_month', '1_3_months', 'flexible']);
    expect(ORDER_STATUSES).toEqual(['new', 'replied', 'closed']);
  });
});

describe('createOrderSchema: name', () => {
  it('trims, and enforces 2 to 80 characters after cleaning', () => {
    expect(createOrderSchema.parse({ ...valid, name: '  Ada  ' }).name).toBe('Ada');
    expect(parse({ name: 'A' }).success).toBe(false);
    expect(parse({ name: ' A ' }).success).toBe(false);
    expect(parse({ name: 'x'.repeat(80) }).success).toBe(true);
    expect(parse({ name: 'x'.repeat(81) }).success).toBe(false);
    expect(parse({ name: '' }).success).toBe(false);
  });

  it('reads as a plain sentence when too short', () => {
    expect(messageFor({ name: 'A' }, 'name')).toBe('Must be at least 2 characters');
    expect(messageFor({ name: '' }, 'name')).toBe('Must be at least 2 characters');
  });

  it('strips control characters', () => {
    expect(createOrderSchema.parse({ ...valid, name: 'Ad\u0000a' }).name).toBe('Ada');
  });
});

describe('createOrderSchema: email', () => {
  it('trims and accepts a normal address', () => {
    expect(createOrderSchema.parse({ ...valid, email: '  ada@example.com ' }).email).toBe(
      'ada@example.com',
    );
  });

  it('rejects things that are not addresses, with a friendly message', () => {
    for (const email of [
      '',
      'ada',
      'ada@',
      '@example.com',
      'ada@@example.com',
      'a b@example.com',
    ]) {
      expect(parse({ email }).success, email).toBe(false);
    }
    expect(messageFor({ email: 'ada' }, 'email')).toBe('Enter a valid email address');
  });

  it('allows up to 254 characters and no more', () => {
    const local = 'a'.repeat(64);
    const domain = `${'b'.repeat(63)}.${'c'.repeat(63)}.${'d'.repeat(57)}.com`;
    const at254 = `${local}@${domain}`;
    expect(at254.length).toBe(254);
    expect(parse({ email: at254 }).success).toBe(true);
    expect(parse({ email: `x${at254}` }).success).toBe(false);
  });
});

describe('createOrderSchema: problem', () => {
  it('needs 10 to 300 characters after cleaning', () => {
    expect(parse({ problem: 'x'.repeat(9) }).success).toBe(false);
    expect(parse({ problem: 'x'.repeat(10) }).success).toBe(true);
    expect(parse({ problem: 'x'.repeat(300) }).success).toBe(true);
    expect(parse({ problem: 'x'.repeat(301) }).success).toBe(false);
    // Padding with spaces can't reach the minimum or hide an overlong text.
    expect(parse({ problem: `short${' '.repeat(20)}` }).success).toBe(false);
    expect(parse({ problem: `${'x'.repeat(301)}${' '.repeat(5)}` }).success).toBe(false);
  });

  it('is required', () => {
    const { problem: _problem, ...rest } = valid;
    expect(createOrderSchema.safeParse(rest).success).toBe(false);
  });
});

describe('createOrderSchema: choices', () => {
  it('rejects values that are not on the list', () => {
    expect(parse({ ideaType: 'mobile_app' }).success).toBe(false);
    expect(parse({ productKind: 'clone' }).success).toBe(false);
    expect(parse({ timeline: 'yesterday' }).success).toBe(false);
    expect(parse({ stack: ['cobol'] }).success).toBe(false);
  });

  it('requires ideaType, productKind and timeline', () => {
    for (const key of ['ideaType', 'productKind', 'timeline']) {
      const { [key]: _removed, ...rest } = valid as Record<string, unknown>;
      expect(createOrderSchema.safeParse(rest).success, key).toBe(false);
    }
  });
});

describe('createOrderSchema: stack', () => {
  it('is optional and defaults to none picked', () => {
    const { stack: _stack, ...rest } = valid;
    expect(createOrderSchema.parse(rest).stack).toEqual([]);
    expect(parse({ stack: [] }).success).toBe(true);
  });

  it('drops repeated picks', () => {
    expect(createOrderSchema.parse({ ...valid, stack: ['python', 'python'] }).stack).toEqual([
      'python',
    ]);
  });

  it('lets "no preference" stand alone but not sit beside real picks', () => {
    expect(parse({ stack: ['no_preference'] }).success).toBe(true);
    expect(parse({ stack: ['no_preference', 'python'] }).success).toBe(false);
    expect(parse({ stack: ['python', 'no_preference'] }).success).toBe(false);
  });

  it('rejects a very long list', () => {
    expect(parse({ stack: Array(50).fill('python') }).success).toBe(false);
  });
});

describe('createOrderSchema: message', () => {
  it('is optional, and blank counts as not given', () => {
    const { message: _message, ...rest } = valid;
    expect(createOrderSchema.parse(rest).message).toBeUndefined();
    expect(createOrderSchema.parse({ ...valid, message: '   ' }).message).toBeUndefined();
    expect(createOrderSchema.parse({ ...valid, message: '' }).message).toBeUndefined();
  });

  it('is trimmed and capped at 1000 characters after cleaning', () => {
    expect(createOrderSchema.parse({ ...valid, message: ' hi ' }).message).toBe('hi');
    expect(parse({ message: 'x'.repeat(1000) }).success).toBe(true);
    expect(parse({ message: 'x'.repeat(1001) }).success).toBe(false);
    expect(parse({ message: `${'x'.repeat(1001)}   ` }).success).toBe(false);
  });

  it('keeps line breaks', () => {
    expect(createOrderSchema.parse({ ...valid, message: 'a\nb' }).message).toBe('a\nb');
  });

  it('does not HTML-escape (outputs escape when they render)', () => {
    expect(createOrderSchema.parse({ ...valid, message: '<b>hi</b> & bye' }).message).toBe(
      '<b>hi</b> & bye',
    );
  });
});

describe('createOrderSchema: spam fields', () => {
  it('needs a Turnstile token', () => {
    const { turnstileToken: _token, ...rest } = valid;
    expect(createOrderSchema.safeParse(rest).success).toBe(false);
    expect(parse({ turnstileToken: '' }).success).toBe(false);
    expect(parse({ turnstileToken: 'x'.repeat(2049) }).success).toBe(false);
  });

  it('passes a filled honeypot through (the API discards it quietly, it is not a validation error)', () => {
    expect(createOrderSchema.parse({ ...valid, website: 'http://spam.example' }).website).toBe(
      'http://spam.example',
    );
  });

  it('ignores fields it does not know (nobody can sneak in a status)', () => {
    // Zod objects drop unknown keys, so a smuggled `status` never reaches the service.
    const parsed = createOrderSchema.parse({ ...valid, status: 'closed', id: 'x' });
    expect('status' in parsed).toBe(false);
    expect('id' in parsed).toBe(false);
  });
});

describe('ORDER_LABELS', () => {
  it('has a plain-language name for every choice, and none for anything else', () => {
    expect(Object.keys(ORDER_LABELS.ideaType).sort()).toEqual([...ORDER_IDEA_TYPES].sort());
    expect(Object.keys(ORDER_LABELS.productKind).sort()).toEqual([...ORDER_PRODUCT_KINDS].sort());
    expect(Object.keys(ORDER_LABELS.stack).sort()).toEqual([...ORDER_STACKS].sort());
    expect(Object.keys(ORDER_LABELS.timeline).sort()).toEqual([...ORDER_TIMELINES].sort());
  });

  it('never shows a code (no underscores) to a person', () => {
    const all = Object.values(ORDER_LABELS).flatMap((group) => Object.values(group));
    for (const label of all) expect(label).not.toMatch(/_/);
  });
});

describe('admin schemas', () => {
  it('lists the "new" queue unless told otherwise', () => {
    expect(adminOrdersQuerySchema.parse({}).status).toBe('new');
    expect(adminOrdersQuerySchema.parse({ status: 'closed' }).status).toBe('closed');
    expect(adminOrdersQuerySchema.safeParse({ status: 'maybe' }).success).toBe(false);
  });

  it('updates a status to a known value only', () => {
    expect(adminOrderUpdateSchema.parse({ status: 'replied' })).toEqual({ status: 'replied' });
    expect(adminOrderUpdateSchema.safeParse({ status: 'deleted' }).success).toBe(false);
    expect(adminOrderUpdateSchema.safeParse({}).success).toBe(false);
  });

  it('describes an order as the admin sees it', () => {
    const entry = {
      id: '0b1f3b9e-8a8e-4c2f-9d0a-6f6a4c2b9e11',
      name: 'Ada',
      email: 'ada@example.com',
      ideaType: 'web_app',
      ingredients: {
        problem: 'A long enough problem.',
        productKind: 'new_product',
        stack: [],
        timeline: 'flexible',
      },
      message: null,
      status: 'new',
      createdAt: '2026-11-27T10:00:00.000Z',
    };
    expect(orderAdminEntrySchema.parse(entry)).toEqual(entry);
  });
});
