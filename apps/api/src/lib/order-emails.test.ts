import { describe, expect, it } from 'vitest';
import {
  buildConfirmationEmail,
  buildNotificationEmail,
  escapeHtml,
  type OrderForEmail,
} from './order-emails.js';

const order: OrderForEmail = {
  id: '0b1f3b9e-8a8e-4c2f-9d0a-6f6a4c2b9e11',
  name: 'Ada Lovelace',
  email: 'ada@example.com',
  ideaType: 'api_backend',
  ingredients: {
    problem: 'Our invoices are reconciled by hand every month.',
    productKind: 'improve_existing',
    stack: ['typescript_node', 'postgres'],
    timeline: '1_3_months',
  },
  message: 'Happy to jump on a call.',
  createdAt: new Date('2026-11-27T10:00:00.000Z'),
};

const notify = { from: 'orders@example.com', to: 'daniel@example.com' };

describe('escapeHtml', () => {
  it('escapes the five characters that can break out of HTML', () => {
    expect(escapeHtml(`<a href="x" onclick='y'>&</a>`)).toBe(
      '&lt;a href=&quot;x&quot; onclick=&#39;y&#39;&gt;&amp;&lt;/a&gt;',
    );
  });
});

describe('notification email (to Daniel)', () => {
  const email = buildNotificationEmail(order, notify);

  it('goes to Daniel, with the visitor as reply-to and the order id inside', () => {
    expect(email.to).toBe('daniel@example.com');
    expect(email.from).toBe('orders@example.com');
    expect(email.replyTo).toBe('ada@example.com');
    expect(email.text).toContain(order.id);
    expect(email.html).toContain(order.id);
  });

  it('has the subject "New order from <name>: <idea>" in plain language', () => {
    expect(email.subject).toBe('New order from Ada Lovelace: An API or backend');
  });

  it('lists every field in words (not codes), in both the text and the HTML', () => {
    for (const part of [email.text, email.html!]) {
      expect(part).toContain('Our invoices are reconciled by hand every month.');
      expect(part).toContain('Improving something that already exists');
      expect(part).toContain('TypeScript / Node.js, PostgreSQL');
      expect(part).toContain('In one to three months');
      expect(part).toContain('Happy to jump on a call.');
      expect(part).not.toContain('improve_existing');
      expect(part).not.toContain('1_3_months');
    }
    expect(email.html).toContain('ada@example.com');
    expect(email.text).toContain('Reply-to: ada@example.com');
  });

  it('says so when no stack was chosen, and leaves out an empty message', () => {
    const bare = buildNotificationEmail(
      { ...order, message: null, ingredients: { ...order.ingredients, stack: [] } },
      notify,
    );
    expect(bare.text).toContain('Stack: Not chosen');
    expect(bare.text).not.toContain('Message:');
  });

  it('escapes every visitor value in the HTML', () => {
    const nasty = buildNotificationEmail(
      {
        ...order,
        name: '<img src=x onerror=alert(1)>',
        email: '"><script>alert(2)</script>@example.com',
        message: '<script>alert(3)</script> & "quotes"',
        ingredients: { ...order.ingredients, problem: '<b>bold</b> problem text here' },
      },
      notify,
    );
    const html = nasty.html!;
    expect(html).not.toContain('<img');
    expect(html).not.toContain('<script');
    expect(html).not.toContain('<b>bold');
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(html).toContain('&lt;script&gt;alert(3)&lt;/script&gt; &amp; &quot;quotes&quot;');
    // The plain-text part is not HTML, so it keeps the text exactly as typed.
    expect(nasty.text).toContain('<script>alert(3)</script> & "quotes"');
  });

  it('keeps line breaks out of the subject, so a name cannot add a header', () => {
    const sneaky = buildNotificationEmail(
      { ...order, name: 'Ada\r\nBcc: spam@example.com' },
      notify,
    );
    expect(sneaky.subject).not.toMatch(/[\r\n]/);
    expect(sneaky.subject).toBe('New order from Ada Bcc: spam@example.com: An API or backend');
  });
});

describe('confirmation email (to the visitor)', () => {
  const email = buildConfirmationEmail(order, {
    from: 'orders@example.com',
    replyTo: 'daniel@example.com',
    ownerName: 'Oluwasemilore',
  });

  it('goes to the visitor, and a reply goes to Daniel', () => {
    expect(email.to).toBe('ada@example.com');
    expect(email.from).toBe('orders@example.com');
    expect(email.replyTo).toBe('daniel@example.com');
  });

  it('is short plain text with the 24-hour promise and a summary of the order', () => {
    expect(email.html).toBeUndefined();
    expect(email.subject).toBe('Order received');
    expect(email.text).toContain('Hi Ada Lovelace,');
    expect(email.text).toContain("I'll reply within 24 hours.");
    expect(email.text).toContain('Our invoices are reconciled by hand every month.');
    expect(email.text).toContain('Improving something that already exists');
    expect(email.text.trimEnd().endsWith('Oluwasemilore')).toBe(true);
  });

  it('never includes the order id or any code', () => {
    expect(email.text).not.toContain(order.id);
    expect(email.text).not.toMatch(/api_backend|improve_existing|typescript_node/);
  });
});
