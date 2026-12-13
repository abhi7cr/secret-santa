// Unit tests for input validation (public/validate.js).
// Run: npm test   (node --test, no dependencies)
const test = require('node:test');
const assert = require('node:assert/strict');
const {
  validateGroupName,
  validateMemberName,
  validateCouple,
  validateGiftIdeas,
  MAX_NAME_LENGTH,
  MAX_GIFT_IDEAS_LENGTH,
} = require('../public/validate.js');

test('group name: empty and whitespace-only are rejected', () => {
  assert.match(validateGroupName(''), /enter a group name/);
  assert.match(validateGroupName('   '), /enter a group name/);
  assert.match(validateGroupName(null), /enter a group name/);
  assert.match(validateGroupName(undefined), /enter a group name/);
});

test('group name: normal names pass, surrounding space is fine', () => {
  assert.equal(validateGroupName('family-2026'), null);
  assert.equal(validateGroupName('  office party  '), null);
});

test('group name: / and # are rejected (they break hash links)', () => {
  assert.match(validateGroupName('a/b'), /cannot contain/);
  assert.match(validateGroupName('a#b'), /cannot contain/);
});

test('group name: too long is rejected, exactly at the limit passes', () => {
  assert.equal(validateGroupName('x'.repeat(MAX_NAME_LENGTH)), null);
  assert.match(validateGroupName('x'.repeat(MAX_NAME_LENGTH + 1)), /too long/);
});

test('member name: empty and whitespace-only are rejected', () => {
  assert.match(validateMemberName('', []), /enter a member name/);
  assert.match(validateMemberName('  ', []), /enter a member name/);
});

test('member name: duplicate in the group is rejected', () => {
  const existing = ['Abhi', 'Sudha', 'Priya'];
  assert.match(validateMemberName('Abhi', existing), /already exists/);
  assert.match(validateMemberName('Sudha', existing), /already exists/);
  assert.equal(validateMemberName('Rahul', existing), null);
});

test('member name: duplicate check ignores case and surrounding space', () => {
  const existing = ['Abhi'];
  assert.match(validateMemberName('abhi', existing), /already exists/);
  assert.match(validateMemberName('  ABHI  ', existing), /already exists/);
});

test('member name: same name in a different group is fine', () => {
  // Validation only sees this group's members.
  assert.equal(validateMemberName('Abhi', ['Sudha', 'Priya']), null);
  assert.equal(validateMemberName('Abhi', []), null);
  assert.equal(validateMemberName('Abhi', undefined), null);
});

test('member name: / and # are rejected', () => {
  assert.match(validateMemberName('a/b', []), /cannot contain/);
  assert.match(validateMemberName('a#b', []), /cannot contain/);
});

test('couple: empty is fine (optional field)', () => {
  assert.equal(validateCouple('Abhi', ''), null);
  assert.equal(validateCouple('Abhi', '   '), null);
  assert.equal(validateCouple('Abhi', null), null);
});

test('couple: normal couple name passes', () => {
  assert.equal(validateCouple('Abhi', 'Sudha'), null);
});

test('couple: cannot be yourself, case-insensitively', () => {
  assert.match(validateCouple('Abhi', 'Abhi'), /cannot be yourself/);
  assert.match(validateCouple('Abhi', ' abhi '), /cannot be yourself/);
});

test('description: empty is fine, too long is rejected', () => {
  assert.equal(validateGiftIdeas(''), null);
  assert.equal(validateGiftIdeas('a book under $25'), null);
  assert.equal(validateGiftIdeas('x'.repeat(MAX_GIFT_IDEAS_LENGTH)), null);
  assert.match(validateGiftIdeas('x'.repeat(MAX_GIFT_IDEAS_LENGTH + 1)),
    /too long/);
});
