// Secret Santa — ported from Firebase/Firestore to Amplify Gen 3
// (Postgres via the vendored amplifygen3.js SDK). No sign-in: the page
// uses the anon role (publishable key); RLS + column grants in
// migrations/ limit what it can do. The shuffle is creator-only: it
// needs the admin token from the admin link, checked server-side by
// the assign_giftees() function.
//
// Links (hash routing, same as the original):
//   #group                register as a member
//   #group/member-name    reveal your giftee + update gift ideas
//   #group/admin/<token>  creator view: member list + Shuffle

const backend = window.amplifygen3.createClient(
  window.AMPLIFY_BACKEND_URL,
  window.AMPLIFY_BACKEND_PUBLISHABLE_KEY
);

const hash = window.location.hash ? window.location.hash.substring(1) : '';
const parts = hash.split('/').map(decodeURIComponent);
const groupName = parts[0] || '';
const isAdmin = parts[1] === 'admin' && !!parts[2];
const adminToken = isAdmin ? parts[2] : null;
const memberName = !isAdmin && parts[1] ? parts[1] : null;

let members = [];

function show(selector, display) {
  document.querySelector(selector).style.display = display;
}

async function loadGroup() {
  const { data, error } = await backend
    .from('groups')
    .select('name')
    .eq('name', groupName);
  if (error) throw error;
  return data && data.length > 0;
}

async function loadMembers() {
  const { data, error } = await backend
    .from('members')
    .select('name,gift_ideas,couple,giftee')
    .eq('group_name', groupName)
    .order('created_at', { ascending: true });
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

  let exists;
  try {
    exists = await loadGroup();
  } catch (e) {
    alert('Could not reach the backend: ' + (e.message || e));
    return;
  }
  if (!exists) {
    alert('No such group!');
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
    await loadMembers();
    renderMemberList();
  } else if (memberName) {
    show('.reveal-container', 'flex');
    await loadMembers();
    const me = members.find(m => m.name === memberName);
    if (me) {
      document.querySelector('.reveal-gift-ideas').value = me.gift_ideas || '';
    }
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
    li.textContent = m.name + (m.giftee ? ' (assigned)' : '');
    list.appendChild(li);
  });
}

function randomToken() {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return [...bytes].map(b => b.toString(16).padStart(2, '0')).join('');
}

async function saveGroup() {
  const name = document.querySelector('.group-name').value.trim();
  if (!name) return;
  const token = randomToken();
  const { error } = await backend
    .from('groups')
    .insert({ name, admin_token: token });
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
    `${base}#${encodeURIComponent(name)}`;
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
  const name = document.querySelector('.member-name').value.trim();
  if (!name) {
    alert('Please enter your name');
    return;
  }
  const giftIdeas = document.querySelector('.register-gift-ideas').value;
  const couple = document.querySelector('.couple').value.trim();
  const { error } = await backend.from('members').insert({
    group_name: groupName,
    name,
    gift_ideas: giftIdeas,
    couple
  });
  const status = document.querySelector('.register-status');
  if (error) {
    if (/duplicate|unique/i.test(error.message || '')) {
      status.textContent =
        `You're already registered as ${name}. Your reveal link: ` +
        `${window.location.origin}${window.location.pathname}` +
        `#${encodeURIComponent(groupName)}/${encodeURIComponent(name)}`;
    } else {
      alert(error.message || error);
    }
    return;
  }
  status.textContent =
    `added successfully! :) Bookmark your reveal link: ` +
    `${window.location.origin}${window.location.pathname}` +
    `#${encodeURIComponent(groupName)}/${encodeURIComponent(name)}`;
}

async function updateGiftIdeas() {
  const giftIdeas = document.querySelector('.reveal-gift-ideas').value;
  const { error } = await backend
    .from('members')
    .update({ gift_ideas: giftIdeas })
    .eq('group_name', groupName)
    .eq('name', memberName);
  if (error) {
    alert(error.message || error);
    return;
  }
  alert('updated gift ideas successfully! :)');
}

// Random derangement with couple exclusion, via backtracking so it
// can't dead-end the way the original greedy shuffle could (last
// person left with only themselves/their couple in the pool).
function computeAssignments(list) {
  const order = [...list].sort(() => Math.random() - 0.5);
  const taken = new Set();
  const result = new Map();

  function allowed(mem, candidate) {
    if (taken.has(candidate.name)) return false;
    if (candidate.name === mem.name) return false;
    if (mem.couple &&
        candidate.name.toLowerCase().includes(mem.couple.toLowerCase())) {
      return false;
    }
    return true;
  }

  function place(i) {
    if (i === order.length) return true;
    const mem = order[i];
    const candidates = list
      .filter(c => allowed(mem, c))
      .sort(() => Math.random() - 0.5);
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
  const { error } = await backend.rpc('assign_giftees', {
    p_group: groupName,
    p_token: adminToken,
    p_assignments: assignments
  });
  if (error) {
    status.textContent = /invalid admin token/i.test(error.message || '')
      ? 'This admin link is not valid for this group.'
      : 'Shuffle failed: ' + (error.message || error);
    return;
  }
  status.textContent =
    `Shuffled! ${members.length} members assigned. ` +
    'They can reveal from their personal links now.';
  await loadMembers();
  renderMemberList();
}

function reveal() {
  const me = members.find(m => m.name === memberName);
  const el = document.querySelector('.your-secret-santa');
  if (!me) {
    el.innerText = `No member named ${memberName} in this group. ` +
      'Check your link, or register from the group link first.';
    return;
  }
  if (!me.giftee) {
    el.innerText = 'Not shuffled yet! Ask your group creator to shuffle, then come back :)';
    return;
  }
  const giftee = members.find(m => m.name === me.giftee);
  const giftIdeas = (giftee && giftee.gift_ideas) ||
    'None yet! :( Wild imagination to the rescue! :)';
  el.innerText = me.giftee + ', Gift Ideas: ' + giftIdeas;
}

init();
