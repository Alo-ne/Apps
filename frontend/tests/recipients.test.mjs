import test from 'node:test';
import assert from 'node:assert/strict';

import { appendRecipient, isValidEmailFormat } from '../lib/webmail/recipients.ts';

test('accepts ordinary and plus-tagged addresses', () => {
  assert.equal(isValidEmailFormat('user@example.com'), true);
  assert.equal(isValidEmailFormat('first.last+tag@sub.example.co'), true);
});

test('rejects separators and display-name syntax that change the To header', () => {
  for (const value of [
    'a@b.co,evil',
    'a@b.co;evil',
    'Name<a@b.co>',
    'a@b.co:evil',
    'a@b.co"x',
  ]) {
    assert.equal(isValidEmailFormat(value), false, value);
  }
});

test('appendRecipient adds trimmed addresses and rejects invalid or duplicate input', () => {
  const first = appendRecipient([], '  user@example.com  ');
  assert.deepEqual(first, { list: ['user@example.com'], error: null });

  const duplicate = appendRecipient(first.list, 'USER@example.com');
  assert.deepEqual(duplicate, { list: ['user@example.com'], error: 'duplicate' });

  const mixed = appendRecipient(first.list, 'Name<a@b.co>');
  assert.deepEqual(mixed, { list: ['user@example.com'], error: 'invalid' });
});
