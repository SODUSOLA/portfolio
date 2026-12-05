import { describe, expect, it } from 'vitest';
import { loadEnv } from './env.js';

describe('loadEnv', () => {
  it('applies defaults for a bare environment', () => {
    const env = loadEnv({});
    expect(env.PORT).toBe(4000);
    expect(env.WEB_ORIGIN).toBe('http://localhost:3000');
    expect(env.TRUST_PROXY).toBe(0);
    expect(env.DATABASE_URL).toBeUndefined();
  });

  it('reads TRUST_PROXY as a number of proxies', () => {
    expect(loadEnv({ TRUST_PROXY: 'false' }).TRUST_PROXY).toBe(0);
    expect(loadEnv({ TRUST_PROXY: 'true' }).TRUST_PROXY).toBe(1);
    expect(loadEnv({ TRUST_PROXY: '3' }).TRUST_PROXY).toBe(3);
    for (const wrong of ['yes', '-1', '10', '1.5']) {
      expect(() => loadEnv({ TRUST_PROXY: wrong })).toThrow(/TRUST_PROXY must be/);
    }
  });

  it('reads CLIENT_IP_HEADER as a lower-case header name, off by default', () => {
    expect(loadEnv({}).CLIENT_IP_HEADER).toBeUndefined();
    expect(loadEnv({ CLIENT_IP_HEADER: '' }).CLIENT_IP_HEADER).toBeUndefined();
    expect(loadEnv({ CLIENT_IP_HEADER: ' CF-Connecting-IP ' }).CLIENT_IP_HEADER).toBe(
      'cf-connecting-ip',
    );
    expect(() => loadEnv({ CLIENT_IP_HEADER: 'not a header' })).toThrow(/CLIENT_IP_HEADER/);
  });

  it('coerces PORT and normalises WEB_ORIGIN (strips path / trailing slash)', () => {
    const env = loadEnv({ PORT: '8080', WEB_ORIGIN: 'https://daniel.dev/' });
    expect(env.PORT).toBe(8080);
    expect(env.WEB_ORIGIN).toBe('https://daniel.dev');
  });

  it('treats blank values as unset', () => {
    const env = loadEnv({ DATABASE_URL: '', ADMIN_KEY: '' });
    expect(env.DATABASE_URL).toBeUndefined();
    expect(env.ADMIN_KEY).toBeUndefined();
  });

  it('production requires DATABASE_URL, ADMIN_KEY and TURNSTILE_SECRET', () => {
    expect(() => loadEnv({ NODE_ENV: 'production' })).toThrow(
      /DATABASE_URL is required in production[\s\S]*ADMIN_KEY is required[\s\S]*TURNSTILE_SECRET is required/,
    );

    const env = loadEnv({
      NODE_ENV: 'production',
      DATABASE_URL: 'postgres://u:p@ep-x-pooler.eu-west-2.aws.neon.tech/db?sslmode=require',
      ADMIN_KEY: 'a'.repeat(24),
      TURNSTILE_SECRET: 'secret',
    });
    expect(env.NODE_ENV).toBe('production');
  });

  it('outside production those three stay optional', () => {
    expect(() => loadEnv({ NODE_ENV: 'development' })).not.toThrow();
    expect(() => loadEnv({ NODE_ENV: 'test' })).not.toThrow();
  });

  it('throws a readable error for invalid values', () => {
    expect(() => loadEnv({ PORT: 'not-a-port' })).toThrow(/PORT/);
    expect(() => loadEnv({ WEB_ORIGIN: 'nope' })).toThrow(/WEB_ORIGIN/);
    expect(() => loadEnv({ ADMIN_KEY: 'short' })).toThrow(/ADMIN_KEY/);
  });

  describe('order emails', () => {
    it('are optional, and the sender defaults to the Resend test address', () => {
      const env = loadEnv({});
      expect(env.RESEND_API_KEY).toBeUndefined();
      expect(env.ORDER_NOTIFY_EMAIL).toBeUndefined();
      expect(env.ORDER_FROM_EMAIL).toBe('onboarding@resend.dev');
    });

    it('accept a plain or a named sender, and a real notify address', () => {
      expect(loadEnv({ ORDER_FROM_EMAIL: 'orders@example.com' }).ORDER_FROM_EMAIL).toBe(
        'orders@example.com',
      );
      expect(loadEnv({ ORDER_FROM_EMAIL: 'Daniel <orders@example.com>' }).ORDER_FROM_EMAIL).toBe(
        'Daniel <orders@example.com>',
      );
      expect(loadEnv({ ORDER_NOTIFY_EMAIL: 'daniel@example.com' }).ORDER_NOTIFY_EMAIL).toBe(
        'daniel@example.com',
      );
    });

    it('treat blank values as unset (a copied .env.example)', () => {
      const env = loadEnv({ RESEND_API_KEY: '', ORDER_NOTIFY_EMAIL: '', ORDER_FROM_EMAIL: '' });
      expect(env.ORDER_NOTIFY_EMAIL).toBeUndefined();
      expect(env.ORDER_FROM_EMAIL).toBe('onboarding@resend.dev');
    });

    it('reject malformed addresses, including header-injection attempts', () => {
      expect(() => loadEnv({ ORDER_NOTIFY_EMAIL: 'not-an-email' })).toThrow(/ORDER_NOTIFY_EMAIL/);
      expect(() => loadEnv({ ORDER_FROM_EMAIL: 'nope' })).toThrow(/ORDER_FROM_EMAIL/);
      expect(() => loadEnv({ ORDER_FROM_EMAIL: 'a@b.co\nBcc: x@y.co' })).toThrow(
        /ORDER_FROM_EMAIL/,
      );
    });

    it('require a notify address when the Resend key is set', () => {
      expect(() => loadEnv({ RESEND_API_KEY: 're_x' })).toThrow(/ORDER_NOTIFY_EMAIL is required/);
      expect(() =>
        loadEnv({ RESEND_API_KEY: 're_x', ORDER_NOTIFY_EMAIL: 'daniel@example.com' }),
      ).not.toThrow();
    });
  });
});
