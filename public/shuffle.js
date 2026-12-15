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
//   If mutual pairs cannot be fully eliminated, returns an assignment
//   with the minimum possible number of them. Returns null only when
//   no assignment exists at all (self/couple rules unsatisfiable).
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

    function allowed(mem, candidate, banMutual) {
      if (taken.has(candidate.name)) return false;
      if (candidate.name === mem.name) return false;
      if (mem.couple &&
          candidate.name.toLowerCase().includes(mem.couple.toLowerCase())) {
        return false;
      }
      // No mutual pairs: if the candidate already draws this member,
      // this member cannot draw the candidate back.
      if (banMutual && result.get(candidate.name) === mem.name) return false;
      return true;
    }

    function place(i) {
      if (i === order.length) return true;
      const mem = order[i];
      const candidates = fisherYates(list.filter(c => allowed(mem, c, true)));
      for (const c of candidates) {
        taken.add(c.name);
        result.set(mem.name, c.name);
        if (place(i + 1)) return true;
        taken.delete(c.name);
        result.delete(mem.name);
      }
      return false;
    }

    if (place(0)) {
      return [...result].map(([name, giftee]) => ({ name, giftee }));
    }

    // Fallback: mutual pairs cannot be fully eliminated for this group
    // (e.g. only 2 people). Minimize their number instead — branch and
    // bound over the same search, counting a mutual pair when the
    // second direction is placed. Node cap keeps pathological groups
    // fast; the best assignment found so far wins.
    let best = null;
    let bestMutual = Infinity;
    let nodes = 0;
    const NODE_CAP = 200000;

    function placeMin(i, mutual) {
      if (mutual >= bestMutual || nodes++ > NODE_CAP) return;
      if (i === order.length) {
        bestMutual = mutual;
        best = [...result].map(([name, giftee]) => ({ name, giftee }));
        return;
      }
      const mem = order[i];
      const candidates = fisherYates(list.filter(c => allowed(mem, c, false)));
      // Try non-mutual candidates first so a good bound is found early.
      candidates.sort((x, y) =>
        (result.get(x.name) === mem.name) - (result.get(y.name) === mem.name));
      for (const c of candidates) {
        taken.add(c.name);
        result.set(mem.name, c.name);
        placeMin(i + 1, mutual + (result.get(c.name) === mem.name ? 1 : 0));
        taken.delete(c.name);
        result.delete(mem.name);
        if (bestMutual === 0) return;
      }
    }

    placeMin(0, 0);
    return best;
  }

  global.computeAssignments = computeAssignments;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { computeAssignments, fisherYates };
  }
})(typeof window !== 'undefined' ? window : globalThis);
