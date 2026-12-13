// Writes public/backend-config.js from the Amplify backend env vars.
// Amplify sets AMPLIFY_BACKEND_URL and AMPLIFY_BACKEND_PUBLISHABLE_KEY for
// each deployment (and `aws amplifygen3 local run` sets them locally).
// Both values are safe in browser code: the publishable key only grants what
// the Postgres RLS policies allow (anon access per migrations/).
// Run as the deploy build step: `node scripts/inject-backend-config.js`.
const fs = require('fs');
const path = require('path');

const url = process.env.AMPLIFY_BACKEND_URL || '';
const key = process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY || '';

const out = `// Generated at build time from Amplify backend env vars. Do not edit by hand.
window.AMPLIFY_BACKEND_URL = ${JSON.stringify(url)};
window.AMPLIFY_BACKEND_PUBLISHABLE_KEY = ${JSON.stringify(key)};
`;

fs.mkdirSync(path.join(__dirname, '..', 'public'), { recursive: true });
fs.writeFileSync(path.join(__dirname, '..', 'public', 'backend-config.js'), out);
console.log('backend-config.js written (url ' + (url ? 'set' : 'MISSING') + ', key ' + (key ? 'set' : 'MISSING') + ')');
