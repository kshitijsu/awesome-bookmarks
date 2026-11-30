// Import bookmarks from an HTML export (the Netscape bookmark file Chrome, Firefox and Safari write).
// The user picks the file, so this needs no extra permission. Nothing here runs on a URL from the web.
const HTML_BOOKMARK_SCHEMES = ['http:', 'https:', 'file:', 'ftp:', 'chrome:', 'chrome-extension:'];
const HTML_CHROME_ACTIONS = /^chrome:\/\/(quit|restart|kill|hang|shorthang|crash|crashdump|gpuclean|gpucrash|gpuhang|memory-exhaust|memory-pressure-[a-z]+|inducebrowser[a-z]+|badcastcrash)\b/i;

// Only addresses the app can safely open are kept; bookmarklets and chrome:// action pages are refused.
function htmlBookmarkUrl(value) {
  const text = String(value ?? '').replace(/\s+/g, ' ').trim();
  if (!text || text.length > 2048) return null;
  let url;
  try { url = new URL(text); } catch { return null; }
  if (!HTML_BOOKMARK_SCHEMES.includes(url.protocol) || HTML_CHROME_ACTIONS.test(url.href)) return null;
  return url.href;
}

// Ignore formatting that doesn't change where a link goes, so the same page in two exports is one bookmark.
function htmlUrlKey(value) {
  try {
    const url = new URL(value);
    url.hash = '';
    if (url.pathname.length > 1) url.pathname = url.pathname.replace(/\/+$/, '');
    return url.href;
  } catch {
    return String(value ?? '');
  }
}

const htmlTitle = value => cleanText(value, 300) || 'Untitled';

// Parsed nodes are plain objects: { title, url } for a link, or { title, children } for a folder.
function parseBookmarkHtml(text) {
  const result = { roots: [], links: 0, folders: 0, skipped: 0 };
  if (typeof text !== 'string' || text.length > 10_000_000) return { ...result, skipped: 1 };
  const doc = new DOMParser().parseFromString(text, 'text/html');
  const root = doc.body?.querySelector('dl');
  if (!root) return result;

  const seen = new Set();
  const readLink = a => {
    const url = htmlBookmarkUrl(a.getAttribute('href'));
    if (!url) { result.skipped++; return null; }
    const key = htmlUrlKey(url);
    if (seen.has(key)) { result.skipped++; return null; }
    seen.add(key);
    result.links++;
    return { title: htmlTitle(a.textContent), url };
  };
  const folderOf = dt => {
    const h3 = [...dt.children].find(c => c.tagName === 'H3');
    return h3 ? { title: htmlTitle(h3.textContent), children: [] } : null;
  };
  const walk = (dl, target, depth) => {
    if (depth > 20) { result.skipped += dl.querySelectorAll('a').length; return; }
    let lastFolder = null;
    for (const child of dl.children) {
      if (child.tagName === 'DT') {
        const folder = folderOf(child);
        const a = [...child.children].find(c => c.tagName === 'A');
        if (folder) {
          result.folders++;
          target.push(folder);
          lastFolder = folder;
          // Some exporters put the folder's <dl> inside the <dt>, others put it just after.
          for (const sub of child.children) if (sub.tagName === 'DL') walk(sub, folder.children, depth + 1);
        } else if (a) {
          const link = readLink(a);
          if (link) target.push(link);
        }
      } else if (child.tagName === 'DL') {
        const prev = child.previousElementSibling;
        const prevFolder = prev?.tagName === 'DT' ? folderOf(prev) : null;
        walk(child, prevFolder && lastFolder ? lastFolder.children : target, prevFolder ? depth + 1 : depth);
      }
    }
  };
  walk(root, result.roots, 0);

  // Browser exports wrap all bookmarks in root folders; bring their contents up one level.
  const roots = result.roots.flatMap(n => !n.url
    && /^(bookmarks? bar|other bookmarks?|mobile bookmarks?|favorites? bar)$/i.test(n.title) ? n.children : [n]);
  return { ...result, roots };
}

function bookmarkTreeCounts(tree) {
  let links = 0, folders = 0;
  const walk = list => { for (const n of list) n.url ? links++ : (folders++, walk(n.children || [])); };
  walk(tree || []);
  return { links, folders };
}

function collectBookmarkUrls(tree, set) {
  for (const n of tree || []) {
    if (n.url) set.add(htmlUrlKey(n.url));
    else collectBookmarkUrls(n.children, set);
  }
}

async function uniqueBookmarkTitle(parentId, base) {
  const titles = new Set((await chrome.bookmarks.getChildren(parentId)).map(n => n.title));
  let title = base, n = 2;
  while (titles.has(title)) title = `${base} (${n++})`;
  return title;
}

// Adds a parsed tree in one new folder in the bookmarks bar. Links already saved anywhere are skipped.
// On any failure the new folder is removed, so a half-import is never left behind.
async function createImportedBookmarks(tree, folderTitle) {
  const [root] = await chrome.bookmarks.getTree();
  const parentId = root.children[0]?.id || root.children[1]?.id;
  if (!parentId) throw new Error('No bookmarks root');
  const seen = new Set();
  collectBookmarkUrls(root.children, seen);
  const folder = await chrome.bookmarks.create({ parentId, title: await uniqueBookmarkTitle(parentId, folderTitle) });
  const counts = { added: 0, skipped: 0 };
  const create = async (list, into) => {
    for (const n of list) {
      if (n.url) {
        const key = htmlUrlKey(n.url);
        if (seen.has(key)) { counts.skipped++; continue; }
        await chrome.bookmarks.create({ parentId: into, title: n.title, url: n.url });
        seen.add(key);
        counts.added++;
      } else {
        const sub = await chrome.bookmarks.create({ parentId: into, title: n.title });
        await create(n.children || [], sub.id);
      }
    }
  };
  try {
    await create(tree, folder.id);
  } catch (err) {
    await chrome.bookmarks.removeTree(folder.id).catch(() => {});
    throw err;
  }
  return { folder, ...counts };
}

// ---- File-picker entry points ----
// New tab: a round button opens the picker; the import gets a toast with Undo.
// Settings: the file input sits in the Backup & Restore section and reports in its status line.
const htmlPicker = document.getElementById('import-html');
const htmlFileInput = document.getElementById('import-html-file');
if (htmlPicker && htmlFileInput) htmlPicker.onclick = () => htmlFileInput.click();
if (htmlFileInput) htmlFileInput.onchange = async () => {
  const file = htmlFileInput.files[0];
  htmlFileInput.value = '';
  if (!file) return;
  const status = document.getElementById('backup-status');
  const say = text => { if (status) status.textContent = text; };
  say('Reading bookmarks…');
  let parsed;
  try {
    parsed = parseBookmarkHtml(await file.text());
  } catch (err) {
    console.error(err);
    return say("Couldn't read that HTML file.");
  }
  if (!parsed.roots.length) return say("That file doesn't contain any bookmarks.");
  try {
    const { folder, added, skipped } = await createImportedBookmarks(parsed.roots, 'Imported bookmarks');
    const totalSkipped = skipped + parsed.skipped;
    const message = `Imported ${added} bookmark${added === 1 ? '' : 's'} into “${folder.title}”`
      + `${totalSkipped ? `; skipped ${totalSkipped} duplicate or unsafe link${totalSkipped === 1 ? '' : 's'}` : ''}.`;
    say(message);
    if (typeof offerUndo === 'function') offerUndo(message, () => chrome.bookmarks.removeTree(folder.id));
  } catch (err) {
    console.error(err);
    say("Couldn't import those bookmarks. Please try again.");
  }
};
