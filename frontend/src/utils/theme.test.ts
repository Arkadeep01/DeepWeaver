import test from 'node:test';
import assert from 'node:assert/strict';
import { isValidThemeId, resolveThemeId, THEME_OPTIONS } from './theme.ts';

test('THEME_OPTIONS includes blue, red, green, and yellow', () => {
  assert.deepEqual(
    THEME_OPTIONS.map((t) => t.id),
    ['blue', 'red', 'green', 'yellow'],
  );
});

test('isValidThemeId accepts only supported theme IDs', () => {
  assert.equal(isValidThemeId('blue'), true);
  assert.equal(isValidThemeId('red'), true);
  assert.equal(isValidThemeId('green'), true);
  assert.equal(isValidThemeId('yellow'), true);
  assert.equal(isValidThemeId('purple'), false);
  assert.equal(isValidThemeId(''), false);
  assert.equal(isValidThemeId(null), false);
});

test('resolveThemeId falls back to blue for invalid or missing values', () => {
  assert.equal(resolveThemeId('red'), 'red');
  assert.equal(resolveThemeId('green'), 'green');
  assert.equal(resolveThemeId('yellow'), 'yellow');
  assert.equal(resolveThemeId('unknown'), 'blue');
  assert.equal(resolveThemeId(undefined), 'blue');
  assert.equal(resolveThemeId(null), 'blue');
});
