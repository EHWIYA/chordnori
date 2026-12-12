import { describe, expect, it } from 'vitest';
import { hashPassword, verifyPassword } from './password.js';

describe('password (argon2id)', () => {
  it('해시를 만들고 검증한다', async () => {
    const hash = await hashPassword('fake-password-123');
    expect(hash.startsWith('$argon2id$')).toBe(true);
    expect(await verifyPassword(hash, 'fake-password-123')).toBe(true);
    expect(await verifyPassword(hash, 'wrong')).toBe(false);
  });
});
