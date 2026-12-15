// Unit tests for the Secret Santa shuffle (public/shuffle.js).
// Run: npm test   (node --test, no dependencies)
const test = require('node:test');
const assert = require('node:assert/strict');
const { computeAssignments } = require('../public/shuffle.js');

const member = (name, couple = '') => ({ name, couple });

// Every invariant a valid assignment must satisfy, checked on each run.
function assertValid(members, assignments) {
  assert.ok(assignments, 'expected an assignment, got null');
  assert.equal(assignments.length, members.length,
    'every member gets exactly one assignment row');

  const names = new Set(members.map(m => m.name));
  const givers = assignments.map(a => a.name);
  const giftees = assignments.map(a => a.giftee);
  assert.deepEqual(new Set(givers), names, 'every member gives once');
  assert.equal(new Set(giftees).size, members.length,
    'every giftee is assigned exactly once (no duplicates)');
  giftees.forEach(g => assert.ok(names.has(g), `giftee ${g} is a member`));

  const byGiver = new Map(assignments.map(a => [a.name, a.giftee]));
  for (const a of assignments) {
    assert.notEqual(a.giftee, a.name, `${a.name} must not get themselves`);
    assert.notEqual(byGiver.get(a.giftee), a.name,
      `${a.name} and ${a.giftee} must not draw each other (mutual pair)`);
    const mem = members.find(m => m.name === a.name);
    if (mem.couple) {
      assert.ok(
        !a.giftee.toLowerCase().includes(mem.couple.toLowerCase()),
        `${a.name} must not get their couple (${mem.couple}), got ${a.giftee}`);
    }
  }
}

test('simple group, no couples: valid derangement', () => {
  const members = ['A', 'B', 'C', 'D', 'E'].map(n => member(n));
  for (let i = 0; i < 100; i++) {
    assertValid(members, computeAssignments(members));
  }
});

test('couples are excluded in both directions', () => {
  const members = [
    member('Abhi', 'Sudha'),
    member('Sudha', 'Abhi'),
    member('Priya', 'Rahul'),
    member('Rahul', 'Priya'),
    member('Meera'),
    member('Kiran'),
  ];
  for (let i = 0; i < 500; i++) {
    const assignments = computeAssignments(members);
    assertValid(members, assignments);
    const byName = Object.fromEntries(assignments.map(a => [a.name, a.giftee]));
    assert.notEqual(byName.Abhi, 'Sudha');
    assert.notEqual(byName.Sudha, 'Abhi');
    assert.notEqual(byName.Priya, 'Rahul');
    assert.notEqual(byName.Rahul, 'Priya');
  }
});

test('couple exclusion is one-way if only one side declares it', () => {
  // Only A declares B as couple; B may still be assigned A.
  const members = [member('A', 'B'), member('B'), member('C')];
  let bGotA = false;
  for (let i = 0; i < 200; i++) {
    const assignments = computeAssignments(members);
    assertValid(members, assignments);
    const byName = Object.fromEntries(assignments.map(a => [a.name, a.giftee]));
    assert.notEqual(byName.A, 'B');
    if (byName.B === 'A') bGotA = true;
  }
  assert.ok(bGotA, 'B should sometimes be assigned A (exclusion is one-way)');
});

test('couple matching is a case-insensitive substring (original semantics)', () => {
  // Registering couple as "sudha" excludes "Sudha Nagarajan".
  const members = [
    member('Abhi', 'sudha'),
    member('Sudha Nagarajan', 'abhi'),
    member('X'),
    member('Y'),
  ];
  for (let i = 0; i < 200; i++) {
    const assignments = computeAssignments(members);
    assertValid(members, assignments);
    const byName = Object.fromEntries(assignments.map(a => [a.name, a.giftee]));
    assert.notEqual(byName.Abhi, 'Sudha Nagarajan');
    assert.notEqual(byName['Sudha Nagarajan'], 'Abhi');
  }
});

test('tight group where greedy shuffle dead-ends still succeeds', () => {
  // 4 people, 2 couples: valid assignments exist but a greedy pass can
  // strand the last person with only their couple left.
  const members = [
    member('A', 'B'), member('B', 'A'),
    member('C', 'D'), member('D', 'C'),
  ];
  for (let i = 0; i < 200; i++) {
    assertValid(members, computeAssignments(members));
  }
});

test('larger group with several couples', () => {
  const members = [];
  for (let i = 0; i < 10; i++) {
    members.push(member(`P${i}a`, `P${i}b`), member(`P${i}b`, `P${i}a`));
  }
  members.push(member('Solo1'), member('Solo2'), member('Solo3'));
  for (let i = 0; i < 100; i++) {
    assertValid(members, computeAssignments(members));
  }
});

test('couple name not in the group is ignored', () => {
  const members = [member('A', 'Nobody'), member('B'), member('C')];
  for (let i = 0; i < 50; i++) {
    assertValid(members, computeAssignments(members));
  }
});

test('impossible: two people who are a couple', () => {
  const members = [member('X', 'Y'), member('Y', 'X')];
  assert.equal(computeAssignments(members), null);
});

test('impossible: single member', () => {
  assert.equal(computeAssignments([member('Only')]), null);
});

test('impossible: a couple plus one person', () => {
  // Ann and Bob exclude each other; whoever of them takes Cat strands
  // the other with only their couple left. No valid assignment.
  const members = [member('Ann', 'Bob'), member('Bob', 'Ann'), member('Cat')];
  assert.equal(computeAssignments(members), null);
});

test('results are actually shuffled, not one fixed assignment', () => {
  const members = ['A', 'B', 'C', 'D', 'E', 'F'].map(n => member(n));
  const seen = new Set();
  for (let i = 0; i < 100; i++) {
    const assignments = computeAssignments(members);
    seen.add(assignments.map(a => `${a.name}->${a.giftee}`).sort().join(','));
  }
  assert.ok(seen.size > 20, `expected varied assignments, saw ${seen.size}`);
});

test('does not mutate the input list', () => {
  const members = [member('A', 'B'), member('B', 'A'), member('C'), member('D')];
  const snapshot = JSON.stringify(members);
  computeAssignments(members);
  assert.equal(JSON.stringify(members), snapshot);
});

test('fisherYates returns a permutation and does not mutate input', () => {
  const { fisherYates } = require('../public/shuffle.js');
  const input = [1, 2, 3, 4, 5, 6, 7, 8];
  const seen = new Set();
  for (let i = 0; i < 200; i++) {
    const out = fisherYates(input);
    assert.deepEqual([...out].sort((a, b) => a - b), input);
    seen.add(out.join(','));
  }
  assert.deepEqual(input, [1, 2, 3, 4, 5, 6, 7, 8]);
  assert.ok(seen.size > 100, `expected varied permutations, saw ${seen.size}`);
});

test('no mutual pairs in a 12-person group with couples', () => {
  const members = [
    member('A', 'B'), member('B', 'A'),
    member('C', 'D'), member('D', 'C'),
    member('E', 'F'), member('F', 'E'),
    member('G'), member('H'), member('I'),
    member('J'), member('K'), member('L'),
  ];
  for (let i = 0; i < 500; i++) {
    assertValid(members, computeAssignments(members));
  }
});

test('two couples: only the two 4-cycles are possible', () => {
  const members = [
    member('A', 'B'), member('B', 'A'),
    member('C', 'D'), member('D', 'C'),
  ];
  const seen = new Set();
  for (let i = 0; i < 200; i++) {
    const assignments = computeAssignments(members);
    assertValid(members, assignments);
    seen.add(assignments.map(a => `${a.name}->${a.giftee}`).sort().join(' '));
  }
  assert.equal(seen.size, 2, `expected exactly 2 shuffles, got ${seen.size}`);
});

test('two people: mutual pair is unavoidable, falls back to minimum', () => {
  const assignments = computeAssignments([member('A'), member('B')]);
  assert.deepEqual(
    assignments.map(a => `${a.name}->${a.giftee}`).sort(),
    ['A->B', 'B->A']);
});

test('three people: always a single 3-cycle', () => {
  const members = ['A', 'B', 'C'].map(n => member(n));
  for (let i = 0; i < 100; i++) {
    assertValid(members, computeAssignments(members));
  }
});
