// Custom icons and your own wallpaper image are too big for Chrome Sync, so they sync through
// Google Drive's hidden app folder instead. The drive.appdata scope lets this extension see only
// its own file there, never the rest of your Drive. Chrome keeps the sign-in token; it's never stored here.
// Bookmark ids differ between computers, so icons are matched by link and title.
const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.appdata';
const DRIVE_NAME = 'awesome-bookmarks.json';
const MAX_DRIVE_FILE = 5 * 1024 * 1024; // Drive's limit for a one-request upload
const DRIVE_CHECK = 5 * 60_000; // new tabs look for changes from other computers at most this often
const DRIVE_ID_RE = /^[\w-]{1,200}$/;

// This computer's sync state: on, syncedAt (Drive's time for the copy we last matched),
// checkedAt, dirty (a change not sent yet), error ('' | 'failed' | 'expired' (signed out) | 'too big').
async function getDrive() {
  const { drive } = await chrome.storage.local.get('drive');
  return drive && typeof drive === 'object' ? drive : {};
}
const setDrive = async patch => chrome.storage.local.set({ drive: { ...await getDrive(), ...patch } });

// interactive: may show Google's consent screen (only from a click). Resolves to null when not signed in.
async function driveToken(interactive) {
  try { return (await chrome.identity.getAuthToken({ interactive, scopes: [DRIVE_SCOPE] })).token || null; } catch { return null; }
}

async function driveFetch(path, init = {}, retried = false) {
  const token = await driveToken(false);
  if (!token) throw Object.assign(new Error('Not signed in to Google'), { expired: true });
  const res = await fetch(`https://www.googleapis.com/${path}`, { ...init, headers: { ...init.headers, Authorization: `Bearer ${token}` } });
  if (res.status === 401 && !retried) { // expired: Chrome fetches a fresh one
    await chrome.identity.removeCachedAuthToken({ token });
    return driveFetch(path, init, true);
  }
  if (res.status === 412) return res; // precondition failed: the caller decides whether to merge and retry
  if (!res.ok) throw new Error(`Drive request failed (${res.status})`);
  return res;
}

async function findDriveFile() {
  const q = new URLSearchParams({ spaces: 'appDataFolder', q: `name = '${DRIVE_NAME}'`, orderBy: 'modifiedTime desc', fields: 'files(id,modifiedTime,etag)' });
  const f = (await (await driveFetch(`drive/v3/files?${q}`)).json()).files?.[0];
  return f && DRIVE_ID_RE.test(f.id) && typeof f.modifiedTime === 'string' && typeof f.etag === 'string' ? f : null;
}

// The file is only trusted after this, like everything else read from storage.
async function readDriveFile(id) {
  const res = await driveFetch(`drive/v3/files/${id}?alt=media`);
  if (Number(res.headers.get('content-length')) > MAX_DRIVE_FILE) throw new RangeError('too big');
  const text = await res.text();
  if (text.length > MAX_DRIVE_FILE) throw new RangeError('too big');
  const data = JSON.parse(text);
  const icons = data?.icons && typeof data.icons === 'object' ? data.icons : {};
  return {
    icons: new Map(Object.entries(icons).filter(([key, v]) => key.length <= MAX_LINK_KEY && validIcon(v)).slice(0, MAX_ICONS)),
    wallpaper: typeof data?.wallpaper === 'string' && IMAGE_RE.test(data.wallpaper) ? data.wallpaper : null,
  };
}

// Bookmark id → its icon's link key for every bookmark on this computer.
async function bookmarkKeys() {
  const keys = new Map();
  (function walk(n) { if (n.url) keys.set(n.id, iconLinkKey(n)); n.children?.forEach(walk); })((await chrome.bookmarks.getTree())[0]);
  return keys;
}

// keepLocal: this computer has changes of its own, so Drive only fills the gaps.
// ponytail: whole-entry last-writer-wins; an icon removed elsewhere while this computer had unsent changes comes back.
async function applyDrive(remote, keys, keepLocal) {
  const local = await readIcons();
  const next = keepLocal ? new Map(local) : new Map();
  for (const [id, key] of keys) if (!next.has(id) && remote.icons.has(key)) next.set(id, remote.icons.get(key));
  if (keepLocal) {
    // This computer has changes of its own: only fill gaps, never rewrite what it has.
    const add = {};
    for (const [id, v] of next) if (!local.has(id)) add[iconKey(id)] = v;
    if (Object.keys(add).length) await chrome.storage.local.set(add);
  } else {
    await replaceIcons(next); // no unsaved changes here: Drive's copy is the truth
  }
  const localWallpaper = await getWallpaperImage();
  if (keepLocal && localWallpaper) return;
  if (remote.wallpaper) await chrome.storage.local.set({ wallpaperImage: remote.wallpaper });
  else if (localWallpaper) await chrome.storage.local.remove('wallpaperImage');
}

async function pushDrive(file, remote, keys) {
  const makeBody = async r => {
    // Icons of bookmarks this computer doesn't have (yet) are kept; this computer decides the rest.
    const out = new Map(r?.icons);
    for (const key of keys.values()) out.delete(key);
    for (const [id, v] of await readIcons()) if (keys.has(id)) out.set(keys.get(id), v);
    const body = JSON.stringify({ icons: Object.fromEntries([...out].slice(-MAX_ICONS)), wallpaper: await getWallpaperImage() });
    if (body.length > MAX_DRIVE_FILE) throw new RangeError('too big');
    return body;
  };
  const json = { 'Content-Type': 'application/json' };
  let target = file, body = await makeBody(remote);
  for (let attempt = 0; ; attempt++) {
    const id = target?.id || (await (await driveFetch('drive/v3/files?fields=id', {
      method: 'POST', headers: json, body: JSON.stringify({ name: DRIVE_NAME, parents: ['appDataFolder'] }),
    })).json()).id;
    if (!DRIVE_ID_RE.test(id)) throw new Error('Unexpected Drive reply');
    const headers = { ...json, ...(target?.etag ? { 'If-Match': target.etag } : {}) };
    const res = await driveFetch(`upload/drive/v3/files/${id}?uploadType=media&fields=modifiedTime`, { method: 'PATCH', headers, body });
    if (res.status === 412 && attempt === 0) {
      // Another computer won the race: merge its file once, then retry against its etag.
      target = await findDriveFile();
      body = await makeBody(target && await readDriveFile(target.id));
      continue;
    }
    if (!res.ok) throw new Error(`Drive request failed (${res.status})`);
    return String((await res.json()).modifiedTime);
  }
}

// push: this computer changed something. Otherwise just look for changes from other computers.
// One run at a time per page; a failed send is retried by the next new tab.
let driveRun = Promise.resolve();
const syncDrive = (push = false) => (driveRun = driveRun.then(async () => {
  const state = await getDrive();
  if (!state.on) return;
  const send = push || state.dirty === true;
  if (!send && Date.now() - (Number(state.checkedAt) || 0) < DRIVE_CHECK) return;
  try {
    const file = await findDriveFile();
    const changed = !!file && file.modifiedTime !== state.syncedAt;
    const keys = await bookmarkKeys();
    const remote = file && (changed || send) ? await readDriveFile(file.id) : null;
    if (changed) await applyDrive(remote, keys, send);
    const syncedAt = send || !file ? await pushDrive(file, remote, keys) : file.modifiedTime;
    await setDrive({ syncedAt, checkedAt: Date.now(), dirty: false, error: '' });
  } catch (err) {
    console.warn('Drive sync:', err.message);
    await setDrive({ checkedAt: Date.now(), dirty: send, error: err instanceof RangeError ? 'too big' : err.expired ? 'expired' : 'failed' });
  }
}));

// Sign-in is the same optional permission the calendar uses, asked for on Connect (so it must run from a click).
async function connectDrive() {
  if (!await chrome.permissions.request({ permissions: ['identity'] })) throw new Error('permission declined');
  // Not driveToken(): its errors are swallowed, and the settings page needs Chrome's reason (see googleError).
  const { token } = await chrome.identity.getAuthToken({ interactive: true, scopes: [DRIVE_SCOPE] });
  if (!token) throw new Error('no token');
  await setDrive({ on: true, dirty: true, syncedAt: '', error: '' }); // the first sync merges both ways
  syncDrive();
  return true;
}

// Stops syncing on this computer. The grant isn't revoked: your other computers still use it.
// The file stays in Drive for them; Google Account → Third-party access removes both.
async function disconnectDrive(calendarOn) {
  await chrome.storage.local.remove('drive');
  const token = await driveToken(false);
  if (token) await chrome.identity.removeCachedAuthToken({ token });
  if (!calendarOn) await chrome.permissions.remove({ permissions: ['identity'] }).catch(() => {});
}
