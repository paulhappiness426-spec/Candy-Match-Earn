'use strict';
// FREE persistent store - saves to Upstash Redis so redeploy never wipes progress
// Needs in Render Environment:
// UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN
// Falls back to local db.json if those are missing

const fs = require('fs');
const path = require('path');

const URL = process.env.UPSTASH_REDIS_REST_URL || '';
const TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN || '';
const KEY = 'candy-db-v1';
const LOCAL_FILE = path.join(__dirname, 'db.json');

let db = { users: {}, withdrawals: [], nextWithdrawalId: 1 };
let saveTimer = null;
let saving = false;

function defaultDb() {
  return { users: {}, withdrawals: [], nextWithdrawalId: 1 };
}

async function loadFromRedis() {
  const r = await fetch(URL + '/get/' + KEY, {
    headers: { Authorization: 'Bearer ' + TOKEN }
  });
  const j = await r.json().catch(() => ({}));
  if (j && j.result) {
    try {
      const parsed = JSON.parse(j.result);
      if (parsed && parsed.users) return parsed;
    } catch (e) {}
  }
  return null;
}

async function saveToRedis() {
  if (!URL || !TOKEN) return;
  if (saving) return;
  saving = true;
  try {
    await fetch(URL + '/set/' + KEY, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + TOKEN, 'Content-Type': 'application/json' },
      body: JSON.stringify({ value: JSON.stringify(db) })
    });
  } catch (e) { console.error('Redis save failed', e.message); }
  saving = false;
}

function loadFromFile() {
  try {
    if (fs.existsSync(LOCAL_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(LOCAL_FILE, 'utf8'));
      if (parsed && parsed.users) return parsed;
    }
  } catch (e) {}
  return defaultDb();
}

const store = {
  load() {
    db = loadFromFile();
    if (URL && TOKEN) {
      loadFromRedis().then(remote => {
        if (remote) {
          db = remote;
          console.log('Loaded DB from Upstash Redis, users:', Object.keys(db.users || {}).length);
        } else {
          console.log('No DB in Redis yet, will create on first save');
          saveToRedis();
        }
      }).catch(e => console.error('Redis load failed', e.message));
    }
    return db;
  },
  data() { return db; },
  save() {
    try { fs.writeFileSync(LOCAL_FILE, JSON.stringify(db)); } catch (e) {}
    if (!URL || !TOKEN) return;
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => { saveToRedis(); }, 500);
  },
  flush() {
    try { fs.writeFileSync(LOCAL_FILE, JSON.stringify(db)); } catch (e) {}
    if (URL && TOKEN) {
      saveToRedis();
    }
  }
};

module.exports = store;
