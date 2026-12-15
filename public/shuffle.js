// Secret Santa assignment algorithm, shared by the page and unit tests
// (test/shuffle.test.js). Loaded as a plain script in the browser;
// required as a module in Node.
//
// computeAssignments(members) -> [{name, giftee}, ...] or null
//   members: [{name, couple}, ...] — couple is the name (or substring)
//   of the person this member must not be assigned, '' for none.
//   Returns a random derangement where nobody gets themselves or their
//   couple, no two people draw each other (no mutual pairs / 2-cycles),
//   and every member is someone's giftee exactly once.
//   Returns null when no valid assignment exists.
(function (global) {
  // Fisher-Yates shuffle (the 2019 original): uniformly random order.
  function fisherYates(array) {
    const a = [...array];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  // Random derangement with couple exclusion: Fisher-Yates supplies the
  // randomness, backtracking guarantees a valid assignment exists or
  // reports none — a plain shuffle could strand the last person with
  // only themselves/their couple left in the pool.
  function computeAssignments(list) {
    const order = fisherYates(list);
    const taken = new Set();
    const result = new Map();

    function allowed(mem, candidate) {
      if (taken.has(candidate.name)) return false;
      if (candidate.name === mem.name) return false;
      if (mem.couple &&
          candidate.name.toLowerCase().includes(mem.couple.toLowerCase())) {
        return false;
      }
      // No mutual pairs: if the candidate already draws this member,
      // this member cannot draw the candidate back.
      if (result.get(candidate.name) === mem.name) return false;
      return true;
    }

    function place(i) {
      if (i === order.length) return true;
      const mem = order[i];
      const candidates = fisherYates(list.filter(c => allowed(mem, c)));
      for (const c of candidates) {
        taken.add(c.name);
        result.set(mem.name, c.name);
        if (place(i + 1)) return true;
        taken.delete(c.name);
        result.delete(mem.name);
      }
      return false;
    }

    if (!place(0)) return null;
    return [...result].map(([name, giftee]) => ({ name, giftee }));
  }

  global.computeAssignments = computeAssignments;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { computeAssignments, fisherYates };
  }
})(typeof window !== 'undefined' ? window : globalThis);
