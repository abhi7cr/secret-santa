// Secret Santa — ported from Firebase/Firestore to Amplify Gen 3
// (Postgres via the vendored amplifygen3.js SDK). No sign-in: the page
// uses the anon role (publishable key); RLS + column grants in
// migrations/ limit what it can do. The shuffle is creator-only: it
// needs the admin token from the admin link, checked server-side by
// the assign_giftees() function.
//
// Links (hash routing). Group/member links carry an unguessable share
// token, verified server-side; knowing the group name alone is not
// enough to register or peek:
//   #group                       create a group
//   #group/<share-token>         register as a member
//   #group/<share-token>/<name>/<member-token>
//                                 personal link: reveal + edit description
//   #group/admin/<token>         creator view: couples + Shuffle

const backend = window.amplifygen3.createClient(
  window.AMPLIFY_BACKEND_URL,
  window.AMPLIFY_BACKEND_PUBLISHABLE_KEY
);

const hash = window.location.hash ? window.location.hash.substring(1) : '';
const parts = hash.split('/').map(decodeURIComponent);
const groupName = parts[0] || '';
const isAdmin = parts[1] === 'admin' && !!parts[2];
const adminToken = isAdmin ? parts[2] : null;
const shareToken = !isAdmin && parts[1] ? parts[1] : null;
const memberName = !isAdmin && parts[2] ? parts[2] : null;
const memberToken = !isAdmin && parts[3] ? parts[3] : null;
const linkToken = adminToken || shareToken;

let members = [];

function show(selector, display) {
  document.querySelector(selector).style.display = display;
}

async function loadMembers() {
  const { data, error } = await backend.rpc('get_members', {
    p_group: groupName,
    p_token: linkToken,
  });
  if (error) throw error;
  members = data || [];
  return members;
}

async function init() {
  if (!groupName) {
    show('.secret-santa', 'block');
    show('.add-group', 'block');
    document.querySelectorAll('.existing-group')
      .forEach(el => { el.style.display = 'none'; });
    return;
  }

  try {
    await loadMembers();
  } catch (e) {
    if (/invalid link/i.test(e.message || '')) {
      alert('This link is not valid — check you copied the full link, ' +
        'including the code after the group name.');
    } else {
      alert('Could not reach the backend: ' + (e.message || e));
    }
    show('.secret-santa', 'block');
    show('.add-group', 'block');
    document.querySelectorAll('.existing-group')
      .forEach(el => { el.style.display = 'none'; });
    return;
  }

  document.querySelector('.title').innerText += ` group ${groupName}`;

  if (isAdmin) {
    show('.admin-container', 'block');
    document.querySelector('.admin-title').innerText =
      `Secret santa admin — group ${groupName}`;
    renderMemberList();
    loadGroupLink();
    refreshAdminGuesses();
  } else if (memberName) {
    show('.reveal-container', 'block');
    const me = members.find(m => m.name === memberName);
    if (me) {
      document.querySelector('.reveal-gift-ideas').value = me.gift_ideas || '';
    }
    refreshMyGuess();
    setInterval(refreshMyGuess, 5000);
  } else {
    show('.secret-santa', 'block');
  }
}

function renderMemberList() {
  const list = document.querySelector('.member-list');
  list.innerHTML = '';
  if (!members.length) {
    list.innerHTML = '<li>No members yet — share the member link!</li>';
    return;
  }
  members.forEach(m => {
    const li = document.createElement('li');
    li.className = 'member-row';

    const head = document.createElement('div');
    head.className = 'member-head';
    const nameEl = document.createElement('span');
    nameEl.className = 'member-name-label';
    nameEl.textContent = m.name;
    head.appendChild(nameEl);
    if (m.assigned) {
      const badge = document.createElement('span');
      badge.className = 'assigned-badge';
      badge.textContent = '🎁 assigned';
      head.appendChild(badge);
    }
    if (m.revealed) {
      const badge = document.createElement('span');
      badge.className = 'assigned-badge';
      badge.textContent = '👁 revealed';
      head.appendChild(badge);
    }
    li.appendChild(head);

    if (m.couple) {
      const coupleEl = document.createElement('div');
      coupleEl.className = 'member-couple';
      coupleEl.textContent = `❤️ couple: ${m.couple} (won't draw each other)`;
      li.appendChild(coupleEl);
    }

    const actions = document.createElement('div');
    actions.className = 'member-actions';
    const reissue = document.createElement('button');
    reissue.className = 'member-action';
    reissue.textContent = 'New personal link';
    reissue.onclick = () => copyPersonalLink(m.name, true);
    actions.appendChild(reissue);
    if (m.couple) {
      const clear = document.createElement('button');
      clear.className = 'member-action danger';
      clear.textContent = 'Clear couple';
      clear.onclick = () => clearCouple(m.name, m.couple);
      actions.appendChild(clear);
    }
    const remove = document.createElement('button');
    remove.className = 'member-action danger';
    remove.textContent = 'Remove member';
    remove.onclick = () => deleteMember(m.name, m.assigned);
    actions.appendChild(remove);
    li.appendChild(actions);
    list.appendChild(li);
  });
  for (const selector of ['.couple-a', '.couple-b']) {
    const select = document.querySelector(selector);
    select.innerHTML = '';
    members.forEach(m => {
      const option = document.createElement('option');
      option.value = m.name;
      option.textContent = m.name;
      select.appendChild(option);
    });
  }
  const b = document.querySelector('.couple-b');
  if (b.options.length > 1) b.selectedIndex = 1;
}

function randomToken() {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return [...bytes].map(b => b.toString(16).padStart(2, '0')).join('');
}

async function saveGroup() {
  const rawName = document.querySelector('.group-name').value;
  const nameError = validateGroupName(rawName);
  if (nameError) { alert(nameError); return; }
  const name = rawName.trim();
  const { data, error } = await backend.rpc('create_group', { p_name: name });
  const token = data && data[0] && data[0].admin_token;
  const share = data && data[0] && data[0].share_token;
  if (error) {
    if (/duplicate|unique/i.test(error.message || '')) {
      alert('a group with the same name already exists. Please choose another name');
    } else {
      alert(error.message || error);
    }
    return;
  }
  const base = window.location.origin + window.location.pathname;
  document.querySelector('.member-link').value =
    `${base}#${encodeURIComponent(name)}/${share}`;
  document.querySelector('.admin-link').value =
    `${base}#${encodeURIComponent(name)}/admin/${token}`;
  show('.created-links', 'block');
  alert(`created the group ${name} successfully! Share the member link with your friends, and keep the admin link for yourself`);
}

async function copyLink(selector) {
  const input = document.querySelector(selector);
  try {
    await navigator.clipboard.writeText(input.value);
    alert('copied to clipboard');
  } catch (e) {
    input.select();
    alert('copy failed — the link is selected, copy it manually');
  }
}

async function addMember() {
  const rawName = document.querySelector('.member-name').value;
  const giftIdeas = document.querySelector('.register-gift-ideas').value;
  const couple = '';

  // Load current members so duplicates get a friendly error here
  // instead of only the database unique-constraint error below.
  try { await loadMembers(); } catch (e) { /* insert will surface it */ }
  const validationError =
    validateMemberName(rawName, members.map(m => m.name)) ||
    validateGiftIdeas(giftIdeas);
  if (validationError) { alert(validationError); return; }
  const name = rawName.trim();
  const { data: newMemberToken, error } = await backend.rpc('register_member', {
    p_group: groupName,
    p_token: shareToken,
    p_name: name,
    p_gift_ideas: giftIdeas,
  });
  const status = document.querySelector('.register-status');
  if (error) {
    if (/duplicate|unique/i.test(error.message || '')) {
      status.textContent =
        `You're already registered as ${name}. Use your personal link ` +
        'from when you registered — or ask the group creator to resend it.';
    } else {
      alert(error.message || error);
    }
    return;
  }
  status.textContent =
    'added successfully! :) Save your personal link — it is the only ' +
    'way to reveal your giftee:';
  document.querySelector('.personal-link').value =
    `${window.location.origin}${window.location.pathname}` +
    `#${encodeURIComponent(groupName)}/${shareToken}/` +
    `${encodeURIComponent(name)}/${newMemberToken}`;
  show('.personal-link-wrap', 'block');
}

async function updateGiftIdeas() {
  const giftIdeas = document.querySelector('.reveal-gift-ideas').value;
  const validationError = validateGiftIdeas(giftIdeas);
  if (validationError) { alert(validationError); return; }
  if (!members.some(m => m.name === memberName)) {
    alert(`No member named ${memberName} in this group. ` +
      'Register from the group link first.');
    return;
  }
  const { error } = await backend.rpc('update_gift_ideas', {
    p_group: groupName,
    p_token: shareToken,
    p_name: memberName,
    p_gift_ideas: giftIdeas,
    p_member_token: memberToken,
  });
  if (error) {
    alert(/invalid personal link/i.test(error.message || '')
      ? 'This is not your personal link — open the link you saved when you registered.'
      : (error.message || error));
    return;
  }
  alert('updated successfully! :)');
}

async function loadGroupLink() {
  const { data: share, error } = await backend.rpc('admin_share_token', {
    p_group: groupName,
    p_token: adminToken,
  });
  if (error || !share) return;
  document.querySelector('.group-link').value =
    `${window.location.origin}${window.location.pathname}` +
    `#${encodeURIComponent(groupName)}/${share}`;
}

async function copyPersonalLink(name, reissue) {
  const status = document.querySelector('.shuffle-status');
  try {
    const { data, error } = await backend.rpc(
      'reissue_member_token',
      { p_group: groupName, p_token: adminToken, p_name: name });
    if (error) throw error;
    const { share_token, member_token } = data[0];
    const link = `${window.location.origin}${window.location.pathname}` +
      `#${encodeURIComponent(groupName)}/${share_token}/` +
      `${encodeURIComponent(name)}/${member_token}`;
    await navigator.clipboard.writeText(link);
    status.textContent =
      `New personal link for ${name} copied — their old link no longer works. Send it to them privately.`;
  } catch (e) {
    alert('Could not get personal link: ' + (e.message || e));
  }
}

async function deleteMember(name, wasAssigned) {
  if (!confirm(`Remove ${name} from group ${groupName}?` +
      (wasAssigned ? ' A shuffle already happened — re-shuffle afterwards.' : ''))) {
    return;
  }
  const status = document.querySelector('.shuffle-status');
  try {
    const { error } = await backend.rpc('delete_member', {
      p_group: groupName,
      p_token: adminToken,
      p_name: name,
    });
    if (error) throw error;
    await loadMembers();
    renderMemberList();
    status.textContent = wasAssigned
      ? `${name} removed. Re-shuffle to fix assignments.`
      : `${name} removed.`;
  } catch (e) {
    alert('Could not remove member: ' + (e.message || e));
  }
}

async function deleteGroup() {
  if (!confirm(`Delete group ${groupName} and all its members? This cannot be undone.`)) {
    return;
  }
  const { error } = await backend.rpc('delete_group', {
    p_group: groupName,
    p_token: adminToken,
  });
  if (error) {
    alert('Could not delete group: ' + (error.message || error));
    return;
  }
  alert(`Group ${groupName} deleted.`);
  window.location.hash = '';
  window.location.reload();
}

async function setCouple(member, couple) {
  const { error } = await backend.rpc('set_couple', {
    p_group: groupName,
    p_token: adminToken,
    p_member: member,
    p_couple: couple,
  });
  if (error) throw error;
}

async function markCouple() {
  const a = document.querySelector('.couple-a').value;
  const b = document.querySelector('.couple-b').value;
  const status = document.querySelector('.shuffle-status');
  if (!a || !b) { alert('Register at least two members first'); return; }
  if (a === b) { alert('Pick two different people'); return; }
  try {
    await setCouple(a, b);
    await setCouple(b, a);
    await loadMembers();
    renderMemberList();
    status.textContent = `${a} ❤️ ${b} — they won't draw each other.`;
  } catch (e) {
    alert('Could not mark couple: ' + (e.message || e));
  }
}

async function clearCouple(member, couple) {
  const status = document.querySelector('.shuffle-status');
  try {
    await setCouple(member, '');
    // Clear the other direction too if it points back.
    const partner = members.find(m => m.name === couple);
    if (partner && partner.couple === member) await setCouple(couple, '');
    await loadMembers();
    renderMemberList();
    status.textContent = `Cleared ${member}'s couple.`;
  } catch (e) {
    alert('Could not clear couple: ' + (e.message || e));
  }
}

// Card-shuffle animation: member name cards riffle around the stage,
// then settle face-down as sealed envelopes. Resolves when done.
// Skipped (instant) for prefers-reduced-motion.
function animateShuffle(names) {
  const stage = document.querySelector('.shuffle-stage');
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    return Promise.resolve();
  }
  stage.innerHTML = '';
  stage.style.display = 'block';
  const cards = names.map((name, i) => {
    const card = document.createElement('div');
    card.className = 'shuffle-card';
    card.textContent = name;
    card.style.zIndex = i;
    stage.appendChild(card);
    return card;
  });
  const width = stage.clientWidth;
  const cardW = 92;
  function scatter() {
    cards.forEach(card => {
      const x = Math.random() * Math.max(0, width - cardW);
      const y = Math.random() * 54;
      const rot = (Math.random() - 0.5) * 36;
      card.style.transform = `translate(${x}px, ${y}px) rotate(${rot}deg)`;
      card.style.zIndex = Math.floor(Math.random() * cards.length);
    });
  }
  scatter();
  return new Promise(resolve => {
    let rounds = 0;
    const timer = setInterval(() => {
      scatter();
      if (++rounds >= 7) {
        clearInterval(timer);
        // Settle into a neat overlapping row, face-down.
        cards.forEach((card, i) => {
          const spread = Math.min(cardW * 0.72, (width - cardW) / Math.max(1, cards.length - 1));
          card.style.transform =
            `translate(${i * spread}px, 28px) rotate(${(i % 2 ? 1 : -1) * 4}deg)`;
          card.classList.add('sealed');
          card.textContent = '🎁';
        });
        setTimeout(() => {
          stage.style.display = 'none';
          stage.innerHTML = '';
          resolve();
        }, 900);
      }
    }, 190);
  });
}

async function shuffle() {
  await loadMembers();
  const status = document.querySelector('.shuffle-status');
  if (members.length < 2) {
    status.textContent = 'Need at least 2 members to shuffle.';
    return;
  }
  const assignments = computeAssignments(members);
  if (!assignments) {
    status.textContent =
      'No valid assignment exists with these couple exclusions — ' +
      'check the couple names and try again.';
    return;
  }
  const animation = animateShuffle(members.map(m => m.name));
  const { error } = await backend.rpc('assign_giftees', {
    p_group: groupName,
    p_token: adminToken,
    p_assignments: assignments
  });
  await animation;
  if (error) {
    status.textContent = /invalid admin token/i.test(error.message || '')
      ? 'This admin link is not valid for this group.'
      : 'Shuffle failed: ' + (error.message || error);
    return;
  }
  status.textContent =
    `✅ Valid shuffle — ${members.length} members assigned, ` +
    'no self or couple matches. Results are hidden, even from you. ' +
    'Members can reveal from their personal links now. ' +
    'Shuffle again anytime to redo it.';
  await loadMembers();
  renderMemberList();
}

async function reveal() {
  document.querySelector('.scratch-wrap').style.display = 'flex';
  const el = document.querySelector('.your-secret-santa');
  const me = members.find(m => m.name === memberName);
  if (!me) {
    el.innerText = `No member named ${memberName} in this group. ` +
      'Check your link, or register from the group link first.';
    return;
  }
  // Giftee comes from get_my_giftee (share token only) — it is never
  // included in the member list, so the admin can't see results.
  const { data, error } = await backend.rpc('get_my_giftee', {
    p_group: groupName,
    p_token: shareToken,
    p_name: memberName,
    p_member_token: memberToken,
  });
  if (error || !data || !data.length) {
    el.innerText = /invalid personal link/i.test((error && error.message) || '')
      ? 'This is not your personal link — open the link you saved when ' +
        'you registered, or ask the group creator to resend it.'
      : 'Could not load your giftee — check your link and try again.';
    return;
  }
  const { giftee, gift_ideas } = data[0];
  if (!giftee) {
    el.innerText = 'Not shuffled yet! Ask your group creator to shuffle, then come back :)';
    return;
  }
  el.innerText = giftee + ' — about them: ' +
    (gift_ideas || 'Nothing shared yet! :( Wild imagination to the rescue! :)');
  initScratch();
}

// Scratch-card reveal: a foil canvas covers the giftee text; scratching
// with mouse or finger erases it (destination-out). Past ~45% cleared
// the rest fades away on its own.
function initScratch() {
  const wrap = document.querySelector('.scratch-wrap');
  const canvas = document.querySelector('.scratch-canvas');
  const ctx = canvas.getContext('2d');
  const dpr = window.devicePixelRatio || 1;
  const rect = wrap.getBoundingClientRect();
  canvas.width = rect.width * dpr;
  canvas.height = rect.height * dpr;
  ctx.scale(dpr, dpr);

  const foil = ctx.createLinearGradient(0, 0, rect.width, rect.height);
  foil.addColorStop(0, '#c1272d');
  foil.addColorStop(0.5, '#e8b64c');
  foil.addColorStop(1, '#c1272d');
  ctx.fillStyle = foil;
  ctx.fillRect(0, 0, rect.width, rect.height);
  ctx.fillStyle = 'rgba(255,250,240,0.95)';
  ctx.font = '700 26px "Mountains of Christmas", cursive';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('✨ Scratch to reveal ✨', rect.width / 2, rect.height / 2);
  canvas.style.display = 'block';
  canvas.style.opacity = '1';

  let scratching = false;
  let lastCheck = 0;

  function scratchAt(event) {
    const r = canvas.getBoundingClientRect();
    const x = event.clientX - r.left;
    const y = event.clientY - r.top;
    ctx.globalCompositeOperation = 'destination-out';
    ctx.beginPath();
    ctx.arc(x, y, 30, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
  }

  function clearedFraction() {
    const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
    let cleared = 0;
    const step = 16; // sample every 4th pixel
    for (let i = 3; i < data.length; i += step) {
      if (data[i] === 0) cleared++;
    }
    return cleared / (data.length / step);
  }

  canvas.onpointerdown = (event) => {
    scratching = true;
    canvas.setPointerCapture(event.pointerId);
    scratchAt(event);
  };
  canvas.onpointermove = (event) => {
    if (!scratching) return;
    scratchAt(event);
    const now = Date.now();
    if (now - lastCheck > 250) {
      lastCheck = now;
      if (clearedFraction() > 0.45) {
        canvas.style.transition = 'opacity 0.5s ease';
        canvas.style.opacity = '0';
        setTimeout(() => { canvas.style.display = 'none'; }, 550);
      }
    }
  };
  canvas.onpointerup = canvas.onpointercancel = () => { scratching = false; };
}

function hideLoading() {
  const screen = document.querySelector('.loading-screen');
  if (!screen) return;
  screen.classList.add('done');
  setTimeout(() => screen.remove(), 450);
}

init().finally(hideLoading);

// Party-day guessing: admin opens guessing, everyone submits who they
// think their Santa was, admin reveals. Server hides guesses and
// Santas until reveal.
async function setGuessState(state) {
  if (state === 'closed' &&
      !confirm('Close guessing now? Guesses lock as they are.')) return;
  if (state === 'revealed' &&
      !confirm('Reveal everyone\'s Santa now? Guessing closes.')) return;
  const { error } = await backend.rpc('set_guess_state', {
    p_group: groupName, p_token: adminToken, p_state: state,
  });
  if (error) { alert('Could not update guessing: ' + (error.message || error)); return; }
  refreshAdminGuesses();
}

async function refreshAdminGuesses() {
  const status = document.querySelector('.guess-admin-status');
  const board = document.querySelector('.scoreboard');
  const { data, error } = await backend.rpc('admin_guesses', {
    p_group: groupName, p_token: adminToken,
  });
  if (error || !data || !data.length) return;
  const { state, submitted, total } = data[0];
  board.innerHTML = '';
  if (state === 'closed') {
    status.textContent = submitted
      ? `Guessing locked — ${submitted} of ${total} members submitted. Reveal Santas when ready.`
      : 'Guessing is closed. Open it at the party.';
  } else if (state === 'open') {
    status.textContent = `Guessing open — ${submitted} of ${total} members submitted.`;
  } else {
    status.textContent = 'Revealed! Final leaderboard:';
    await renderLeaderboard(board, adminToken);
  }
}

// Ranked scores after reveal. Token may be share (member) or admin.
async function renderLeaderboard(listEl, token) {
  const { data, error } = await backend.rpc('guess_leaderboard', {
    p_group: groupName, p_token: token,
  });
  if (error || !data) return false;
  listEl.innerHTML = '';
  const top = data.length ? data[0].score : null;
  data.forEach((r, i) => {
    const li = document.createElement('li');
    const medal = r.score === top && top > 0 ? '🏆 ' : `${i + 1}. `;
    li.textContent = `${medal}${r.name} — ${r.score} / ${r.total} correct`;
    listEl.appendChild(li);
  });
  return true;
}

// True while the member has unsaved edits in the guess form, so the
// 5s poll doesn't clobber what they're picking.
let guessFormDirty = false;
let guessFormState = null;

async function refreshMyGuess() {
  if (!memberName || !memberToken) return;
  const { data, error } = await backend.rpc('get_my_guesses', {
    p_group: groupName, p_token: shareToken,
    p_name: memberName, p_member_token: memberToken,
  });
  if (error || !data || !data.length) return;
  const state = data[0].state;
  const answered = data.filter(r => r.guessed_santa).length;
  const section = document.querySelector('.guess-section');
  const form = document.querySelector('.guess-form');
  const status = document.querySelector('.guess-status');
  const results = document.querySelector('.guess-results');

  if (state === 'closed' && !answered) {
    section.style.display = 'none';
    guessFormState = state;
    return;
  }
  section.style.display = 'block';

  if (state === 'open') {
    // Don't rebuild the form under the member's fingers.
    if (guessFormDirty && guessFormState === 'open') return;
    form.style.display = 'block';
    results.innerHTML = '';
    renderGuessRows(data);
    status.textContent = answered
      ? `Saved ${answered} of ${data.length} guesses. You can change them until guessing closes.`
      : 'Who is everyone\'s Santa? Pick for each person, then Save.';
  } else if (state === 'closed') {
    form.style.display = 'none';
    guessFormDirty = false;
    status.textContent =
      `Your guesses are locked (${answered} of ${data.length} answered).`;
    renderGuessResults(data, false);
  } else {
    form.style.display = 'none';
    guessFormDirty = false;
    const score = data.filter(r => r.correct).length;
    status.textContent = `Revealed! You scored ${score} of ${data.length}.`;
    renderGuessResults(data, true);
    document.querySelector('.leaderboard-title').style.display = 'block';
    renderLeaderboard(document.querySelector('.leaderboard'), shareToken);
  }
  guessFormState = state;
}

function renderGuessRows(rows) {
  const wrap = document.querySelector('.guess-rows');
  wrap.innerHTML = '';
  rows.forEach(r => {
    const row = document.createElement('div');
    row.className = 'guess-row';
    const label = document.createElement('label');
    label.textContent = r.about === memberName
      ? 'Who is YOUR Santa?'
      : `Who is ${r.about}'s Santa?`;
    const select = document.createElement('select');
    select.className = 'guess-select';
    select.dataset.about = r.about;
    const blank = document.createElement('option');
    blank.value = '';
    blank.textContent = '— pick —';
    select.appendChild(blank);
    members.filter(m => m.name !== r.about).forEach(m => {
      const option = document.createElement('option');
      option.value = m.name;
      option.textContent = m.name;
      select.appendChild(option);
    });
    select.value = r.guessed_santa || '';
    select.onchange = () => { guessFormDirty = true; };
    row.appendChild(label);
    row.appendChild(select);
    wrap.appendChild(row);
  });
}

function renderGuessResults(rows, revealed) {
  const results = document.querySelector('.guess-results');
  results.innerHTML = '';
  rows.forEach(r => {
    const li = document.createElement('li');
    if (!revealed) {
      li.textContent = `${r.about}'s Santa: ${r.guessed_santa || '—'}`;
    } else if (r.correct) {
      li.textContent = `✅ ${r.about}'s Santa was ${r.actual_santa} — you got it!`;
    } else {
      li.textContent =
        `${r.about}'s Santa was ${r.actual_santa || '?'} (you guessed ${r.guessed_santa || '—'})`;
    }
    results.appendChild(li);
  });
}

async function submitGuesses() {
  const guesses = [...document.querySelectorAll('.guess-select')]
    .filter(s => s.value)
    .map(s => ({ about: s.dataset.about, santa: s.value }));
  const { error } = await backend.rpc('submit_guesses', {
    p_group: groupName, p_token: shareToken, p_name: memberName,
    p_member_token: memberToken, p_guesses: guesses,
  });
  if (error) {
    alert(/not open/i.test(error.message || '')
      ? 'Guessing just closed — your guesses are locked as they were.'
      : 'Could not save guesses: ' + (error.message || error));
    guessFormDirty = false;
    refreshMyGuess();
    return;
  }
  guessFormDirty = false;
  refreshMyGuess();
}
