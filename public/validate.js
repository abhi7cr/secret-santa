// Input validation for Secret Santa, shared by the page and unit tests
// (test/validate.test.js). Each validator returns an error string, or
// null when the input is fine. The database enforces the same rules
// with constraints (see migrations/), so these are for friendly errors,
// not the only line of defense.
(function (global) {
  const MAX_NAME_LENGTH = 50;
  const MAX_GIFT_IDEAS_LENGTH = 500;

  // Names go into hash links (#group/member), so '/' and '#' would
  // break routing.
  function validateName(value, label) {
    const name = (value || '').trim();
    if (!name) return `Please enter a ${label}`;
    if (name.length > MAX_NAME_LENGTH) {
      return `${label} is too long (max ${MAX_NAME_LENGTH} characters)`;
    }
    if (name.includes('/') || name.includes('#')) {
      return `${label} cannot contain / or #`;
    }
    return null;
  }

  function validateGroupName(value) {
    return validateName(value, 'group name');
  }

  // existingNames: names already registered in the group. Duplicate
  // check is case-insensitive and ignores surrounding whitespace, so
  // "Abhi" and " abhi " collide.
  function validateMemberName(value, existingNames) {
    const error = validateName(value, 'member name');
    if (error) return error;
    const name = value.trim().toLowerCase();
    const taken = (existingNames || [])
      .some(n => n.trim().toLowerCase() === name);
    if (taken) return `A member named ${value.trim()} already exists in this group`;
    return null;
  }

  function validateCouple(memberName, couple) {
    const c = (couple || '').trim();
    if (!c) return null; // couple is optional
    if (c.length > MAX_NAME_LENGTH) {
      return `Couple name is too long (max ${MAX_NAME_LENGTH} characters)`;
    }
    if (c.toLowerCase() === (memberName || '').trim().toLowerCase()) {
      return 'Your couple cannot be yourself';
    }
    return null;
  }

  function validateGiftIdeas(value) {
    if ((value || '').length > MAX_GIFT_IDEAS_LENGTH) {
      return `Gift ideas are too long (max ${MAX_GIFT_IDEAS_LENGTH} characters)`;
    }
    return null; // empty gift ideas are fine
  }

  const api = {
    validateGroupName,
    validateMemberName,
    validateCouple,
    validateGiftIdeas,
    MAX_NAME_LENGTH,
    MAX_GIFT_IDEAS_LENGTH,
  };
  Object.assign(global, api);
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
