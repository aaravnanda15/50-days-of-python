{
const $ = (t, p = {}, ...kids) => { const e = document.createElement(t);
  for (const k in p) k in e && k !== 'list' ? e[k] = p[k] : e.setAttribute(k, p[k]);
  e.append(...kids.flat().filter(x => x != null && x !== false)); return e; };
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const byId = id => document.getElementById(id), main = byId('main'), topBar = byId('top'), foot = byId('foot');
let DAYS = [], TOPICS = [], S = {last: 1, solved: {}, code: {}, v: 2};
const STAGES = ['First programs', 'Decisions', 'Repetition', 'Functions', 'Collections', 'Real programs', 'Command AI', 'How computers work'];

// ---------- saving ----------
let store = null, timers = {};
const saveEl = document.getElementById('save');
const local = () => { try { localStorage.setItem('py50', JSON.stringify(S)); } catch { if (window.CLASS) saveEl.textContent = 'Not saved: this browser blocks storage'; } };
function save(day) { local(); if (!store) return;
  clearTimeout(timers[day]); timers[day] = setTimeout(async () => {
    try { await store.doc('day-' + day).set({solved: S.solved[day] || {}, code: S.code[day] || {}, pos2: S.pos?.[day] || 0, at: Date.now()}); saveEl.textContent = ''; }
    catch { saveEl.textContent = 'Saved on this device only'; } }, 1200); }
let testT; function saveTests(keep) { if (!keep) S.testsAt = Date.now(); local(); if (!store) return; clearTimeout(testT); testT = setTimeout(() => store.doc('tests2').set({tests: S.tests || [], cur: S.cur || null, at: S.testsAt}).catch(() => { saveEl.textContent = 'Saved on this device only'; }), 800); }
let fresh = true; try { const o = JSON.parse(localStorage.getItem('py50')); if (o?.solved) { S = {...S, ...o}; fresh = false;
  // The lessons were rewritten: what was solved and typed in the old ones stays, but places and tests of the old days don't fit the new ones.
  if (o.v !== 2) S = {...S, v: 2, last: 1, pos: {}, oldTests: o.tests || [], tests: [], cur: null, testsAt: 0}; } } catch {}
async function cloud() {
  const db = await window.claude?.use?.('db'), user = await window.claude?.use?.('user'); if (!db || !user) return;
  const id = await user.id(); if (!id) return;
  const col = db.collection('data/users/' + id), snap = await col.get(); let changed = false;
  for (const d of snap.docs) { if (d.id === 'files') { const f = d.data().files || {}; S.files = fresh ? {...S.files, ...f} : {...f, ...S.files}; continue; } if (d.id === 'tests2') { const v = d.data(); if ((v.at || 0) > (S.testsAt || 0)) { S.tests = v.tests || []; S.cur = v.cur || null; S.testsAt = v.at; changed = true; } continue; } const n = d.id?.replace('day-', ''); if (!/^[pq]?\d+$/.test(n)) continue; const v = d.data();
    const a = S.solved[n] || {}, b = {...a, ...(v.solved || {})};
    if (Object.keys(b).length > Object.keys(a).length) changed = true;
    S.solved[n] = b; S.code[n] = {...(v.code || {}), ...(S.code[n] || {})}; if (v.pos2 && !S.pos?.[n]) (S.pos ??= {})[n] = v.pos2; }
  store = col; local(); if (changed) { if (!main.contains(document.activeElement)) route(); }
  for (const n in S.solved) if (!snap.docs.some(d => d.id === 'day-' + n)) save(n);
  if (S.testsAt && !snap.docs.some(d => d.id === 'tests2')) saveTests(true);
}
const need = d => d.blocks.filter(b => b.key && !b.opt);
const solved = (d, k) => !!S.solved[d.n]?.[k];
const isDone = d => need(d).every(b => solved(d, b.key));

// ---------- Python ----------
let worker, ready, job = null, seq = 0;
function boot() { worker = new Worker(window.OFFLINE ? OFFLINE.worker : 'worker.js');
  ready = new Promise((ok, no) => { worker.onmessage = ({data}) => { if ('ready' in data) data.ready ? ok() : no(new Error(data.error)); else if (job?.id === data.id) { job.ok(data); } };
    worker.onerror = e => { e.preventDefault?.(); no(new Error('Python could not start. Reload the page.')); }; }); ready.catch(() => {}); }
let chain = Promise.resolve();
function once(o) { const run = async () => { if (!worker) boot();
    try { await ready; } catch (e) { return {out: '', ok: false, error: e.message, tests: []}; }
    return new Promise(res => { const id = ++seq, reset = () => { worker.terminate(); worker = null; job = null; boot(); };
      let t = setTimeout(() => { reset(); res({out: '', ok: false, error: 'Stopped after 8 seconds. Look for a loop that never ends.', tests: []}); }, 8000), asked = null;
      // A program that waits for input() has reported what it printed so far. If it does not come to rest (a bare except can swallow the stop), it is restarted.
      job = {id, ok: d => { if (d.need) { asked = {out: d.out, need: true, ok: false, tests: []}; clearTimeout(t); t = setTimeout(() => { reset(); res(asked); }, 300); return; } clearTimeout(t); job = null; res(d.idle ? asked : d); }}; worker.postMessage({id, ...o}); }); };
  return chain = chain.then(run, run); }
// o.ask(result) gets the next line from the person. The program then runs again from the start with every answer so far, which looks the same as if it had waited.
async function py(o) { const {ask, ...rest} = o, typed = [...(o.typed || [])], seed = Math.floor(Math.random() * 1e9) + 1;
  for (;;) { const r = await once({...rest, typed, seed}); if (!r.need) return r;
    if (!ask) return {...r, error: 'EOFError: this program waits for input()'};
    const a = await ask(r); if (a === null) return {...r, error: 'You stopped the program.'}; typed.push(a); } }
const asker = el => r => new Promise(res => { const inp = $('input', {ariaLabel: 'Type the answer for the program', autocapitalize: 'off', spellcheck: false}); inp.setAttribute('autocomplete', 'off');
  const f = $('form', {className: 'ask'}, inp, $('button', {className: 'go'}, 'Enter'), $('button', {type: 'button', className: 'alt', onclick: () => res(null)}, 'Stop')); f.onsubmit = e => { e.preventDefault(); inp.disabled = true; res(inp.value); };
  el.replaceChildren(r.out, f); inp.focus({preventScroll: true}); f.scrollIntoView({block: 'nearest'}); });

// ---------- text and code ----------
const KW = 'False None True and as assert async await break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield'.split(' ');
const TOK = /(#[^\n]*)|([fFrRbB]{0,2}(?:"""[\s\S]*?(?:"""|$)|'''[\s\S]*?(?:'''|$)|"(?:\\.|[^"\\\n])*"?|'(?:\\.|[^'\\\n])*'?))|(\b\d[\d_.]*\b)|([A-Za-z_]\w*)|([\s\S])/g;
const hi = s => { let r = ''; for (const m of s.matchAll(TOK)) r += m[1] ? `<span class="c">${esc(m[1])}</span>` : m[2] ? `<span class="s">${esc(m[2])}</span>` : m[3] ? `<span class="n">${m[3]}</span>` : m[4] && KW.includes(m[4]) ? `<span class="k">${m[4]}</span>` : esc(m[0]); return r; };
const inl = s => esc(s).replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>').replace(/\[([^\]]+)\]\((#[\w-]+)\)/g, '<a href="$2">$1</a>');
function md(src) { let h = '', L = src.split('\n'), i = 0;
  while (i < L.length) { const l = L[i];
    if (l.startsWith('```')) { const c = []; i++; while (i < L.length && !L[i].startsWith('```')) c.push(L[i++]); i++; h += `<pre><code>${hi(c.join('\n'))}</code></pre>`; }
    else if (/^[-\d]+\.? /.test(l) && /^(- |\d+\. )/.test(l)) { const o = /^\d/.test(l) ? 'ol' : 'ul'; h += `<${o}>`; while (i < L.length && /^(- |\d+\. )/.test(L[i])) h += `<li>${inl(L[i++].replace(/^(- |\d+\. )/, ''))}</li>`; h += `</${o}>`; }
    else if (l.startsWith('|')) { let n = 0; h += '<div class="scroll"><table>'; while (i < L.length && L[i].startsWith('|')) { const t = n++ ? 'td' : 'th'; h += '<tr>' + L[i++].slice(1, -1).split(/(?<!\\)\|/).map(c => `<${t}>${inl(c.trim().replace(/\\\|/g, '|'))}</${t}>`).join('') + '</tr>'; } h += '</table></div>'; }
    else if (!l.trim()) i++;
    else { const p = []; while (i < L.length && L[i].trim() && !/^(- |\d+\. |\||```)/.test(L[i])) p.push(L[i++]); h += `<p>${inl(p.join(' '))}</p>`; } }
  return h; }
const prose = s => $('div', {innerHTML: md(s || '')});
function editor(id, text, onInput, label) {
  const pre = $('pre', {ariaHidden: 'true'}), ta = $('textarea', {id, value: text, spellcheck: false, autocapitalize: 'off', ariaLabel: label || 'Python code'});
  ta.setAttribute('autocorrect', 'off');
  const nums = $('pre', {ariaHidden: 'true', className: 'nums'}), bad = $('i', {className: 'badline', hidden: true});
  const draw = () => { pre.innerHTML = hi(ta.value) + '\n '; nums.textContent = ta.value.split('\n').map((_, i) => i + 1).join('\n'); bad.hidden = true; };
  const mark = n => { bad.hidden = !(n > 0 && n <= ta.value.split('\n').length); bad.style.setProperty('--n', n - 1); };
  // The box scrolls, not the text field in it, so the box has to follow the line you type in.
  const follow = () => { const box = ta.closest('.ed'); if (!box) return; const st = getComputedStyle(ta), lh = parseFloat(st.lineHeight), pad = parseFloat(st.paddingTop), before = ta.value.slice(0, ta.selectionEnd), n = before.split('\n').length - 1, y = pad + n * lh;
    box.scrollTop = Math.max(y + lh + pad - box.clientHeight, Math.min(box.scrollTop, y - (n ? 0 : pad)));
    const w = 52, x = w + 8 + (before.length - before.lastIndexOf('\n') - 1) * parseFloat(st.fontSize) * .6; box.scrollLeft = Math.max(x + 24 - box.clientWidth, Math.min(box.scrollLeft, x - w - 24)); };
  ta.addEventListener('input', () => { draw(); onInput?.(ta.value); follow(); });
  ta.addEventListener('keyup', e => { if (/^(Arrow|Home|End|Page)/.test(e.key)) follow(); });
  const put = (s, a, b) => { ta.setRangeText(s, a, b, 'end'); ta.dispatchEvent(new Event('input')); };
  let esc1 = false;
  ta.addEventListener('keydown', e => { const a = ta.selectionStart, b = ta.selectionEnd, v = ta.value, ls = v.lastIndexOf('\n', a - 1) + 1;
    if (e.key === 'Escape') { esc1 = true; return; }
    if (e.key === 'Tab' && !esc1) { e.preventDefault();
      if (e.shiftKey) { const n = v.slice(ls).match(/^ {0,4}/)[0].length; ta.setRangeText('', ls, ls + n, 'preserve'); ta.dispatchEvent(new Event('input')); } else put('    ', a, b); }
    else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); (ta.closest('section')?.querySelector('[data-run]') || byId('go'))?.click(); }
    else if (e.key === 'Enter' && a === b) { e.preventDefault(); const line = v.slice(ls, a); put('\n' + line.match(/^ */)[0] + (/:\s*(#.*)?$/.test(line) ? '    ' : ''), a, b); }
    esc1 = false; });
  draw(); const el = $('div', {className: 'ed'}, nums, $('div', {className: 'z'}, bad, pre, ta)); el.mark = mark; return {el, ta, get value() { return ta.value; }, set value(v) { ta.value = v; draw(); onInput?.(v); }};
}
const show = (out, r) => { out.replaceChildren(r.out || '', r.error ? $('span', {className: 'err'}, (r.out && !r.out.endsWith('\n') ? '\n' : '') + r.error) : ''); if (!r.out && !r.error) out.textContent = '(ran with no output)'; if (r.error) out.closest('section')?.querySelector('.ed')?.mark(+(r.error.match(/line (\d+)/g)?.pop().slice(5) || 0)); };
const busy = async (b, f) => { const t = b.textContent; b.disabled = true; b.textContent = worker ? 'Running…' : 'Starting Python…'; try { return await f(); } finally { b.disabled = false; b.textContent = t; } };

// ---------- Claude, when the page may use it ----------
const sampleP = Promise.resolve(window.claude?.use?.('sample')).catch(() => null);
// The class version has no AI of its own: it copies text for whichever one the student uses.
async function copy(text, btn, box) { const name = btn.textContent; let ok = true; try { await navigator.clipboard.writeText(text); } catch { ok = false; }
  if (ok) { btn.textContent = 'Copied. Paste it into any AI'; setTimeout(() => btn.textContent = name, 2500); box.replaceChildren(); return; }
  const ta = $('textarea', {className: 'plain', value: text, readOnly: true, ariaLabel: 'Text to copy'}); box.replaceChildren($('p', {}, 'Your browser blocked copying. Copy this text yourself:'), ta); ta.select(); }
function checkKeys(b, text, msg) { let v; try { v = JSON.parse(text.trim()); } catch {} const o = Array.isArray(v) ? v[0] : v; const miss = o && typeof o === 'object' ? b.keys.filter(k => !(k in o)) : null;
  msg.className = 'msg ' + (miss && !miss.length ? 'ok' : 'no'); msg.textContent = !miss ? 'json.loads would fail: the reply is not pure JSON.' : miss.length ? 'Valid JSON, but these keys are missing: ' + miss.join(', ') : 'Valid JSON with every key. Your code could use this reply.'; }
// What is on the screen now, in words: the task, what the person typed, and the last result.
const about = (d, b, page) => { const typed = [...main.querySelectorAll('textarea:not([readonly]),input:not([type=checkbox]),select')].map(e => e.value).filter(v => v.trim()).join('\n'), res = [...main.querySelectorAll('.out,.msg,.tests .x')].filter(e => !e.hidden).map(e => e.textContent.trim()).filter(Boolean).join('\n').slice(-900);
  return `${page.replace(/\*\*/g, '')}\n${b?.text || d.intro || ''}${b?.code && b.type !== 'run' ? '\n\n' + b.code.replace(/\[\[.*?\]\]/g, '____') : ''}${b?.lines ? '\n\nLines to put in order:\n' + b.mix.map(i => b.lines[i]).join('\n') : ''}${b?.pairs ? '\n\nTo match: ' + b.pairs.map(p => p[0]).join('; ') : ''}${b?.opts ? '\n\nChoices:\n' + b.opts.map(o => '- ' + o.t).join('\n') : ''}${typed ? `\n\nMy work so far:\n${typed}` : ''}${res ? `\n\nResult:\n${res}` : ''}`; };
const who = d => `I am a beginner on ${d.practice ? 'a practice day' : `day ${d.n} (${d.title})`} of a Python course.`;
function askButton(d, b, title) { const work = b && (b.key || b.type === 'run' || b.type === 'explain');
  if (window.CLASS) { const box = $('div', {className: 'copied'}), cp = $('button', {type: 'button', onclick: () => { if (!box.isConnected) main.firstChild.append(box); copy(`${who(d)} ${work ? 'Give me a hint, not the solution.' : 'Explain this to me in simpler words, with one tiny example.'}\n\n${about(d, b, title)}\n\n${work ? 'In at most 70 words, say what is wrong or missing, then ask me one question or give one small hint. Do not write the corrected code.' : 'Use at most 100 words, then ask me one question to check that I understood.'}`, cp, box); }}, 'Copy question for AI'); return cp; }
  const btn = $('button', {type: 'button', hidden: true, onclick: () => openAsk(d, b, title, work)}, 'Ask Claude'); sampleP.then(s => { if (s) btn.hidden = false; }); return btn; }
function openAsk(d, b, title, work) { const box = byId('ask'), log = $('div', {className: 'talk', role: 'status'}), ta = $('textarea', {className: 'plain short', id: 'ask-q', rows: 2, placeholder: 'What is not clear?', ariaLabel: 'Your question'}), said = [];
  const send = async q => { const s = await sampleP; if (!s || go.disabled) return; go.disabled = nudge.disabled = true; ta.value = ''; log.append($('p', {className: 'q'}, q)); const a = $('p', {}, 'Thinking…'); log.append(a); a.scrollIntoView({block: 'nearest'});
    try { const {text} = await s(`You coach a beginner on ${d.practice ? 'a practice day' : `day ${d.n} (${d.title})`} of a Python course. This is on their screen:\n${about(d, b, title)}\n\n${said.length ? 'So far:\n' + said.join('\n') + '\n\n' : ''}They ask: ${q}\n\nAnswer in at most 90 words of plain text, in short everyday sentences. ${work ? 'This is an exercise: explain and give one small hint or question, but never write the solution code.' : 'Use a tiny example if it helps.'} Say plainly what is wrong if something is wrong.`, {onText: ({text}) => { a.textContent = text; a.scrollIntoView({block: 'nearest'}); }}); a.textContent = text ?? a.textContent; said.push('They: ' + q, 'You: ' + a.textContent); }
    catch (e) { a.textContent = e.code === 'rate_limited' ? 'Too many questions just now. Try again in a minute.' : 'Claude is not available here.'; }
    go.disabled = nudge.disabled = false; ta.focus(); };
  const go = $('button', {type: 'submit', className: 'main'}, 'Ask'), nudge = $('button', {type: 'button', onclick: () => send(work ? 'Give me a nudge.' : 'Explain this in simpler words.')}, work ? 'Give me a nudge' : 'Explain it more simply');
  const f = $('form', {}, $('h2', {}, 'Ask Claude'), log, ta, $('div', {className: 'acts'}, $('button', {type: 'button', onclick: () => box.close()}, 'Close'), nudge, go)); f.onsubmit = e => { e.preventDefault(); if (ta.value.trim()) send(ta.value.trim()); };
  ta.onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); f.requestSubmit(); } }; box.replaceChildren(f); box.showModal(); ta.focus(); }

// ---------- SQL ----------
const DB = {shop: `create table customers(id integer primary key, name text, city text);
create table products(id integer primary key, name text, price real, stock integer);
create table orders(id integer primary key, customer_id integer references customers(id), product_id integer references products(id), qty integer, day text);
insert into customers values(1,'Mira','Pune'),(2,'Dev','Delhi'),(3,'Sana','Pune'),(4,'Leo','Mumbai');
insert into products values(1,'Notebook',60,40),(2,'Pen',15,200),(3,'Lamp',900,5),(4,'Backpack',1500,0),(5,'Charger',650,12);
insert into orders values(1,1,1,3,'2027-01-04'),(2,1,3,1,'2027-01-05'),(3,2,2,10,'2027-01-05'),(4,3,1,2,'2027-01-06'),(5,3,5,1,'2027-01-07'),(6,2,3,1,'2027-01-08');`};
async function SQL(db, q) { const r = await py({code: `import sqlite3, json
_c = sqlite3.connect(":memory:")
_c.executescript(${JSON.stringify(DB[db || 'shop'])})
_q = [x for x in ${JSON.stringify(q)}.split(";") if x.strip()]
_r = None
for x in _q: _r = _c.execute(x)
print(json.dumps({"cols": [d[0] for d in _r.description] if _r else [], "rows": _r.fetchall() if _r else []}))`});
  return r.ok ? JSON.parse(r.out) : {error: (r.error || '').split('\n').pop(), rows: [], cols: []}; }
function sqlTable(el, r) { el.replaceChildren(r.error ? $('p', {className: 'msg no'}, r.error) : r.cols.length ? $('table', {}, $('tr', {}, r.cols.map(c => $('th', {}, c))), r.rows.map(x => $('tr', {}, x.map(v => $('td', {}, v === null ? 'NULL' : String(v)))))) : $('p', {}, 'Done. This statement returns no rows.')); }
window.LAB = {py, SQL, sqlTable, editor, show, busy};

// ---------- terminal ----------
S.files ??= {'hello.py': 'name = "you"\nfor i in range(3):\n    print(i, "hello", name)\n', 'scores.csv': 'name,score\nMira,81\nDev,67\nSana,92\n'};
const HELP = `Type Python and press Enter. Names you define stay until you reload.
Blocks: after a line ending in ":" keep typing, then press Enter on an empty line.
Files:  ls    cat FILE    edit FILE    python FILE    rm FILE    clear`;
function terminal(id) { const log = $('div'), inp = $('input', {id, ariaLabel: 'Terminal input', autocapitalize: 'off', spellcheck: false}), pr = $('span', {}, '>>>'); inp.setAttribute('autocomplete', 'off');
  let buf = [], past = [], at = 0; const box = $('div', {className: 'term live'}), edit = $('div'), put = (t, c = '') => { if (t) log.append($('div', {className: c}, t.replace(/\n$/, ''))); };
  const openEd = n => { const e = editor(id + '-ed', S.files[n] || '', null, 'File ' + n); edit.replaceChildren($('p', {className: 'kind'}, 'Editing ' + n), e.el, $('div', {className: 'row'}, $('button', {onclick: () => { S.files[n] = e.value; saveFiles(); put('saved ' + n); }}, 'Save'), $('button', {className: 'go', onclick: () => { S.files[n] = e.value; saveFiles(); exec('python ' + n); }}, 'Save and run'), $('button', {className: 'alt', onclick: () => edit.replaceChildren()}, 'Close'))); e.ta.focus(); };
  async function send(code, repl) { inp.disabled = true; const live = $('div'); log.append(live); const r = await py({code, repl, files: S.files, ask: q => { const a = asker(live)(q); box.scrollTop = box.scrollHeight; return a; }}); live.remove(); put(r.out); put(r.error, 'err'); if (r.files) { S.files = r.files; saveFiles(); } inp.disabled = false; inp.focus({preventScroll: true}); box.scrollTop = box.scrollHeight; }
  async function exec(v) { const m = v.match(/^(ls|cat|rm|edit|python|python3|clear|help)(?:\s+([\w.-]+))?$/);
    if (!m || (m[1] === 'help' && m[2])) return send(v, 'line'); const [, k, f] = m;
    if (k === 'clear') return log.replaceChildren(); if (k === 'help') return put(HELP); if (k === 'ls') return put(Object.keys(S.files).join('   ') || '(no files)');
    if (!f) return put(k.startsWith('python') ? 'You are already in Python. Give a file name to run one.' : k + ' needs a file name'); if (k === 'edit') return openEd(f);
    if (!(f in S.files)) return put(f + ': no such file', 'err'); if (k === 'cat') return put(S.files[f]); if (k === 'rm') { delete S.files[f]; saveFiles(); return; } return send(S.files[f], 'file'); }
  const form = $('form', {}, pr, inp); form.onsubmit = async e => { e.preventDefault(); const v = inp.value; inp.value = ''; put(pr.textContent + ' ' + v, 'you'); if (v.trim()) { past.push(v); at = past.length; }
    if (buf.length) { if (v.trim()) { buf.push(v); return; } const c = buf.join('\n'); buf = []; pr.textContent = '>>>'; return send(c, 'line'); }
    const open = s => (s.match(/[([{]/g) || []).length > (s.match(/[)\]}]/g) || []).length; if (/:\s*$/.test(v) || open(v)) { buf = [v]; pr.textContent = '...'; return; }
    if (v.trim()) await exec(v.trim()); box.scrollTop = box.scrollHeight; };
  inp.onkeydown = e => { if (e.key === 'ArrowUp' && at > 0) { inp.value = past[--at]; e.preventDefault(); } else if (e.key === 'ArrowDown') { inp.value = past[++at] || ''; at = Math.min(at, past.length); } else if (e.key === 'Tab') { e.preventDefault(); inp.setRangeText('    ', inp.selectionStart, inp.selectionEnd, 'end'); } };
  put(HELP); box.append(log, form); return $('div', {}, box, edit); }
let ft; function saveFiles() { local(); if (store) { clearTimeout(ft); ft = setTimeout(() => store.doc('files').set({files: S.files}).catch(() => {}), 1200); } }
{ // the terminal drawer: drag its top edge to resize, or below MIN to close it
  const drawer = document.getElementById('drawer'), MIN = 130, top = () => innerHeight - 64;
  const size = h => { h = Math.round(Math.max(MIN, Math.min(top(), h))); document.documentElement.style.setProperty('--dh', h + 'px'); grip.setAttribute('aria-valuenow', Math.round(100 * h / innerHeight)); return h; };
  const keep = h => { S.termH = h; local(); };
  window.openTerm = () => toggle(drawer.hidden); const toggle = on => { if (on && !drawer.contains(grip)) drawer.append(grip, terminal('term')); drawer.hidden = !on; for (const e of document.querySelectorAll('.tb')) e.textContent = on ? 'Close terminal' : 'Terminal'; document.body.classList.toggle('open', on);
    if (on) { size(S.termH || innerHeight * .5); drawer.querySelector('input').focus({preventScroll: true}); } };
  const grip = $('div', {id: 'grip', tabIndex: 0, title: 'Drag to resize. Double-click for full height.'}); for (const [k, v] of Object.entries({role: 'separator', 'aria-orientation': 'horizontal', 'aria-label': 'Resize the terminal', 'aria-valuemin': 0, 'aria-valuemax': 100})) grip.setAttribute(k, v);
  let from = null, want = 0;
  grip.onpointerdown = e => { if (e.button) return; from = [e.clientY, drawer.offsetHeight]; want = from[1]; grip.setPointerCapture(e.pointerId); e.preventDefault(); };
  grip.onpointermove = e => { if (!from) return; want = from[1] + from[0] - e.clientY; size(want); drawer.classList.toggle('closing', want < MIN - 50); };
  grip.onpointerup = grip.onpointercancel = e => { if (!from) return; const start = from[1]; from = null; drawer.classList.remove('closing'); if (e.type === 'pointerup' && want < MIN - 50) { size(start); toggle(false); } else if (want !== start) keep(size(want)); };
  grip.ondblclick = () => keep(size(drawer.offsetHeight < top() - 8 ? top() : innerHeight * .5));
  grip.onkeydown = e => { const d = {ArrowUp: 40, ArrowDown: -40, Home: 9999, End: -9999}[e.key]; if (d) { e.preventDefault(); keep(size(drawer.offsetHeight + d)); } };
  addEventListener('resize', () => { if (!drawer.hidden) size(S.termH || innerHeight * .5); }); }

// ---------- optional help for coding exercises ----------
// Blanks one or two tokens in each line the learner has to write. Any filling that passes the checks counts.
function gaps(b) { const had = new Set((b.start || '').split('\n').map(l => l.trim())), L = b.solution.split('\n');
  const T = /(#.*)|([fFrRbB]{0,2}(?:"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'))|(\b\d[\d_.]*\b)|([A-Za-z_]\w*)|(==|!=|<=|>=|\+=|-=|\*=|\/\/|\*\*|[<>+*\/%-])/g;
  let own = L.map((l, i) => i).filter(i => L[i].trim() && !had.has(L[i].trim()) && !/^\s*(#|"""|import |from )/.test(L[i]));
  const each = own.length < 4 ? 2 : 1; if (own.length > 9) own = own.filter((_, i) => Math.floor(i * 9 / own.length) !== Math.floor((i - 1) * 9 / own.length));
  const parts = [], words = []; let text = '';
  L.forEach((l, i) => { let at = 0; if (own.includes(i)) { const c = [...l.matchAll(T)].filter(m => m[3] || m[4] || m[5]).map((m, k) => ({m, v: (m[5] ? 4 : KW.includes(m[0]) ? 3 : m[3] ? 3 : 2) + ((i + k) % 3) * .7}));
      const pick = c.sort((x, y) => y.v - x.v).slice(0, each).map(x => x.m).sort((x, y) => x.index - y.index);
      for (const m of pick) { text += l.slice(at, m.index); parts.push(text); text = ''; words.push(m[0]); at = m.index + m[0].length; } }
    text += l.slice(at) + (i < L.length - 1 ? '\n' : ''); }); parts.push(text); return {parts, words}; }
function gapBox(b, c) { const {parts, words} = gaps(b), ins = [], pre = $('pre'), msg = $('p', {className: 'msg', role: 'status'}), out = $('pre', {className: 'out'}); let now = null;
  parts.forEach((p, i) => { pre.append($('span', {innerHTML: hi(p)})); if (i < words.length) { const e = $('input', {className: 'gap', ariaLabel: 'Gap ' + (i + 1), autocapitalize: 'off', spellcheck: false, onfocus: () => now = e}); e.setAttribute('autocomplete', 'off'); e.style.width = Math.max(5, words[i].length + 3) + 'ch'; ins.push(e); pre.append(e); } });
  const bank = $('div', {className: 'bank'}, [...new Set(words)].sort((x, y) => (x.length * 7 + x.charCodeAt(0)) % 11 - (y.length * 7 + y.charCodeAt(0)) % 11).map(w => $('button', {className: 'alt', onclick: () => { const e = now && !now.value ? now : ins.find(x => !x.value); if (e) { e.value = w; now = null; } }}, w)));
  const go = $('button', {}, 'Check the gaps');
  go.onclick = () => busy(go, async () => { if (ins.some(e => !e.value.trim())) { msg.className = 'msg no'; msg.textContent = 'Fill every gap first.'; return; }
    const r = await py({code: parts.map((p, i) => p + (ins[i]?.value ?? '')).join(''), tests: b.tests, files: b.files, typed: b.typed}); show(out, r); const ok = r.ok && r.tests.every(t => t[1]);
    ins.forEach((e, i) => e.className = 'gap ' + (ok || e.value.trim() === words[i] ? 'good' : 'bad'));
    msg.className = 'msg ' + (ok ? 'ok' : 'no'); msg.textContent = ok ? 'That works. Now cover it up and write it in the editor from memory. That is the step that makes it stick.' : 'Not yet. Look at the marked gaps.'; if (ok) c.win(2); });
  return [$('p', {}, 'The program is here with holes in it. Tap a word to put it into the next gap, or type.'), bank, pre, $('div', {className: 'row'}, go), msg, out]; }
function help(b, c, ed, aid) { const btns = []; let open = ''; const weak = shaky();
  const show = k => { open = open === k ? '' : k; aid.replaceChildren(...(open === 'plan' ? planBox() : open === 'gaps' ? gapBox(b, c) : [])); if (open) aid.append($('div', {className: 'row'}, $('button', {className: 'alt', onclick: () => show(open)}, 'Back to the editor'))); };
  const planBox = () => [$('p', {}, 'Turn one comment into code, run it, then do the next one.'), $('pre', {innerHTML: `<code>${hi(b.plan)}</code>`}), $('div', {className: 'row'}, $('button', {className: 'alt', onclick: e => { if (ed.value.trim() !== b.start.trim() && e.target.dataset.sure !== '1') { e.target.dataset.sure = '1'; e.target.textContent = 'This replaces your code. Click again'; return; } ed.value = b.plan; show('plan'); }}, 'Put it in the editor'))];
  if (b.plan) btns.push($('button', {className: 'alt', onclick: () => show('plan')}, 'Show the plan'));
  if (b.tests?.length && gaps(b).words.length > 2) btns.push($('button', {className: 'alt', onclick: () => show('gaps')}, 'Fill the gaps'));
  if (b.plan && !c.done && weak.length) { show('plan'); aid.prepend($('p', {className: 'kind'}, `Open because of your last test (${weak[0].name}). Go back to the editor when you want to try alone.`)); }
  return btns; }

// ---------- blocks ----------
const NAMES = {text: 'Read', plan: 'Plan', walk: 'Watch it run', tip: 'Tips and tricks', explain: 'In your own words', sql: 'Query it', run: 'Run it', predict: 'Predict', quiz: 'Quick check', order: 'Put it in order', fill: 'Fill the gaps', code: 'Write code', trace: 'Trace it', match: 'Match up', widget: 'Play with it', term: 'Practice terminal', prompt: 'Try a real prompt', do: 'On your own computer (optional)'};
const B = {
  text: (d, b) => [prose(b.text)],
  tip: (d, b) => [prose(b.text)],
  part: (d, b) => [prose(b.text)],
  explain(d, b, c) { const ta = $('textarea', {className: 'plain short', id: c.id, value: c.get() || '', ariaLabel: 'Your explanation', oninput: () => { c.set(ta.value); }}), box = $('div'), msg = $('p', {className: 'msg', role: 'status'});
    const cmp = $('button', {onclick: () => { if (ta.value.trim().length < 40) { msg.className = 'msg no'; msg.textContent = 'Write two or three sentences first. Struggling to say it shows you exactly what is not clear yet.'; return; } msg.textContent = ''; box.replaceChildren($('p', {className: 'kind'}, 'One good answer. What did yours leave out?'), prose(b.answer)); }}, 'Compare with an answer');
    const ask = () => `A beginner on day ${d.n} of a Python course was asked:\n${b.text}\n\nA good answer:\n${b.answer}\n\nTheir answer:\n${ta.value}\n\nIn at most 70 words of plain text: say what they understood, and name the one thing that is wrong or missing. Be direct, no empty praise.`;
    const more = $('button', {className: 'alt', hidden: !window.CLASS}, window.CLASS ? 'Copy for any AI' : 'Let Claude check it'), rep = $('div', {className: 'msg', role: 'status'});
    if (window.CLASS) more.onclick = () => copy(ask(), more, rep); else { sampleP.then(s => { if (s) more.hidden = false; });
      more.onclick = async () => { const s = await sampleP; more.disabled = true; rep.textContent = 'Thinking…'; try { await s(ask(), {onText: ({text}) => rep.textContent = text}); } catch { rep.textContent = 'Claude is not available just now. Compare with the answer.'; } more.disabled = false; }; }
    return [prose(b.text), ta, $('div', {className: 'row'}, cmp, more), msg, rep, box]; },
  run(d, b, c) { const out = $('pre', {className: 'out'}), ed = editor(c.id, c.get() ?? b.code, c.set), go = $('button', {'data-run': 1}, 'Run');
    let typed = b.typed ? $('input', {id: c.id + '-in', value: b.typed.join(', '), ariaLabel: 'Typed input, separated by commas'}) : null;
    go.onclick = () => busy(go, async () => show(out, await py({code: ed.value, files: b.files, typed: typed?.value.trim() ? typed.value.split(',').map(s => s.trim()) : [], ask: asker(out)})));
    return [prose(b.text), ed.el, typed && $('label', {}, 'Answers for input(), separated by commas. Empty the box to type them one by one while it runs. ', typed), $('div', {className: 'row'}, go, $('button', {className: 'alt', onclick: () => ed.value = b.code}, 'Reset')), out]; },
  quiz(d, b, c) { const msg = $('p', {className: 'msg', role: 'status'}), els = [];
    const pick = (i, quiet) => { const ok = b.opts[i].ok; if (!ok) c.miss?.(b.opts[i].t); els[i].classList.add(ok ? 'good' : 'bad');
      msg.className = 'msg ' + (ok ? 'ok' : 'no'); msg.innerHTML = ok ? `Right. <span class="why">${inl(b.why)}</span>` : 'Not that one. Look again and try another.';
      if (ok) { els.forEach(e => e.disabled = true); if (!quiet) c.win(); b.after?.(); } };
    b.opts.forEach((o, i) => els.push($('button', {className: b.pred ? 'mono' : '', onclick: () => pick(i), innerHTML: b.pred ? esc(o.t) : inl(o.t)})));
    const r = [prose(b.text), b.code && $('pre', {innerHTML: `<code>${hi(b.code)}</code>`}), $('div', {className: 'opts'}, els), msg];
    c.answer = () => pick(b.opts.findIndex(o => o.ok)); if (c.done) pick(b.opts.findIndex(o => o.ok), true); return r; },
  predict(d, b, c) { const out = $('pre', {className: 'out'}), go = $('button', {className: 'alt', hidden: !c.done}, 'Run it to see');
    go.onclick = () => busy(go, async () => show(out, await py({code: b.code, files: b.files})));
    return [...B.quiz(d, {...b, after: () => go.hidden = false}, c), $('div', {className: 'row'}, go), out]; },
  order(d, b, c) { const pool = $('div', {className: 'lines'}), ans = $('div', {className: 'lines'}), msg = $('p', {className: 'msg', role: 'status'}), out = $('pre', {className: 'out'});
    ans.dataset.e = 'Tap lines below to build the program here'; pool.dataset.e = 'All lines used';
    const mk = t => { const e = $('button', {type: 'button', textContent: t}); e.onclick = () => (e.parentNode === pool ? ans : pool).append(e); return e; };
    const L = b.lines; c.answer = () => { pool.replaceChildren(); ans.replaceChildren(...L.map(mk)); }; if (c.done) L.forEach(t => ans.append(mk(t))); else b.mix.forEach(i => pool.append(mk(L[i])));
    const go = $('button', {'data-run': 1}, 'Check');
    go.onclick = () => busy(go, async () => { const got = [...ans.children].map(e => e.textContent), same = got.join('\n') === L.join('\n');
      if (got.length < L.length) { msg.className = 'msg no'; msg.textContent = `${L.length - got.length} lines are still unused.`; return; }
      const r = await py({code: got.join('\n')}); show(out, r); ans.classList.remove('right'); const ok = same || (r.ok && r.out === (await py({code: L.join('\n')})).out);
      msg.className = 'msg ' + (ok ? 'ok' : 'no'); msg.textContent = ok ? 'That is it.' : r.ok ? 'It runs, but the output is not what the goal asks for.' : 'Python cannot run that order yet. Read the error, then move a line.'; ans.classList.toggle('right', ok); if (ok) c.win(); else c.miss?.(got.join('\n')); });
    return [prose(b.text), ans, pool, $('div', {className: 'row'}, go, $('button', {className: 'alt', onclick: () => { ans.replaceChildren(); pool.replaceChildren(...b.mix.map(i => mk(L[i]))); }}, 'Start again')), msg, out]; },
  fill(d, b, c) { const parts = b.code.split(/\[\[(.*?)\]\]/), ins = [], pre = $('pre'), msg = $('p', {className: 'msg', role: 'status'}), out = $('pre', {className: 'out'});
    parts.forEach((p, i) => { if (i % 2) { const a = p.split('||')[0], e = $('input', {className: 'gap', id: `${c.id}-${i}`, value: c.done ? a : '', ariaLabel: 'Gap ' + (i + 1) / 2, autocapitalize: 'off', spellcheck: false}); e.style.width = Math.max(5, a.length + 3) + 'ch'; e.setAttribute('autocomplete', 'off'); ins.push([e, p.split('||')]); pre.append(e); } else pre.append($('span', {innerHTML: hi(p)})); });
    const make = f => { let j = 0; return parts.map((p, i) => i % 2 ? f(j++) : p).join(''); }, go = $('button', {'data-run': 1}, 'Check');
    go.onclick = () => busy(go, async () => { if (c.test && ins.some(([e]) => !e.value.trim())) { msg.className = 'msg no'; msg.textContent = 'Fill every gap first.'; return; } const eq = ([e, a]) => a.some(x => x.replace(/\s|"/g, '') === e.value.replace(/\s|"/g, '').replace(/'/g, '')) || a.some(x => x.replace(/\s/g, '') === e.value.replace(/\s/g, ''));
      const r = await py({code: make(j => ins[j][0].value || '___'), files: b.files}); show(out, r); let ok = ins.every(eq);
      if (!ok && r.ok && ins.every(([e]) => e.value.trim())) ok = r.out === (await py({code: make(j => ins[j][1][0]), files: b.files})).out;
      ins.forEach(x => { x[0].classList.toggle('good', ok || eq(x)); x[0].classList.toggle('bad', !ok && !eq(x)); });
      msg.className = 'msg ' + (ok ? 'ok' : 'no'); msg.textContent = ok ? 'All gaps right.' : 'Check the marked gaps.'; if (ok) c.win(); else c.miss?.(make(j => ins[j][0].value)); });
    c.answer = () => ins.forEach(([e, a]) => e.value = a[0]);
    ins.forEach(([e]) => e.addEventListener('keydown', k => k.key === 'Enter' && go.click()));
    return [prose(b.text), pre, $('div', {className: 'row'}, go), msg, out]; },
  code(d, b, c) { let last = 'not run yet', shown = 0; const out = $('pre', {className: 'out'}), ed = editor(c.id, c.get() ?? b.start, c.set), go = $('button', {'data-run': 1}, 'Run and check');
    const list = $('ul', {className: 'tests'}, b.tests.map(t => $('li', {className: c.done ? 'y' : ''}, t[0]))), hints = $('ol', {className: 'hints'}), msg = $('p', {className: 'msg', role: 'status'});
    go.onclick = () => busy(go, async () => { const r = await py({code: ed.value, tests: b.tests, files: b.files, typed: b.typed, ask: asker(out)}); show(out, r); r.tests.forEach(t => { const m = !t[1] && /^NameError: name '(\w+)' is not defined/.exec(t[2] || ''); if (m) t[2] = `Your program has no ${m[1]} yet.`; }); last = (r.out || '').slice(-800) + '\n' + (r.error || '') + '\n' + r.tests.filter(t => !t[1]).map(t => 'Failed: ' + t[0] + ' ' + t[2]).join('\n');
      [...list.children].forEach((li, i) => { const t = r.tests[i]; li.className = t ? t[1] ? 'y' : 'x' : ''; li.replaceChildren(b.tests[i][0], t && !t[1] && t[2] ? $('small', {}, t[2]) : ''); });
      const n = r.tests.filter(t => t[1]).length, ok = r.ok && n === b.tests.length; msg.className = 'msg ' + (ok ? 'ok' : 'no');
      msg.textContent = ok ? 'Every check passes.' : r.ok ? `${n} of ${b.tests.length} checks pass. Next: ${b.tests[r.tests.findIndex(t => !t[1])]?.[0] || ''}${/[.?!]$/.test(b.tests[r.tests.findIndex(t => !t[1])]?.[0]) ? '' : '.'} ${r.tests.find(t => !t[1])?.[2] || ''}` : 'It stopped with an error. Read the last line first.'; if (ok) { c.win(); sol.hidden = false; } else c.miss?.(ed.value); });
    const sol = $('button', {className: 'alt', hidden: !c.done && b.hints.length > 0, onclick: () => { if (!confirmed) { confirmed = true; sol.textContent = 'Really show it? Click again'; return; } solBox.hidden = !solBox.hidden; sol.textContent = solBox.hidden ? 'Show one solution' : 'Hide the solution'; }}, 'Show one solution');
    let confirmed = c.done; c.answer = () => sol.hidden = false; const solBox = $('pre', {hidden: true, className: 'sol', innerHTML: `<code>${hi(b.solution)}</code>`});
    const hint = $('button', {className: 'alt', hidden: !b.hints.length, onclick: () => { hints.append($('li', {innerHTML: inl(b.hints[shown++])})); if (shown >= b.hints.length) { hint.hidden = true; sol.hidden = false; } }}, 'Hint');
    if (c.test) { const just = $('button', {className: 'alt', onclick: () => busy(just, async () => show(out, await py({code: ed.value, files: b.files, typed: b.typed, ask: asker(out)})))}, 'Only run it'); return [prose(b.text), ed.el, list, $('div', {className: 'row'}, go, just), msg, out]; }
    const aid = $('div', {className: 'aid'}), H = help(b, c, ed, aid), checks = $('button', {className: 'alt', onclick: () => { list.hidden = !list.hidden; checks.textContent = list.hidden ? 'Checks' : 'Hide checks'; }}, 'Checks'); list.hidden = true;
    return [prose(b.text), ed.el, list, $('div', {className: 'row'}, go, hint, H, checks, sol, $('button', {className: 'alt', onclick: () => ed.value = b.start}, 'Reset')), msg, out, aid, hints, solBox]; },
  trace(d, b, c) { const ins = [], msg = $('p', {className: 'msg', role: 'status'});
    const t = $('table', {}, $('tr', {}, b.cols.map(x => $('th', {}, x))), b.rows.map((r, i) => $('tr', {}, r.map((v, j) => { const m = v.match(/^\[(.*)\]$/); if (!m) return $('td', {}, v);
      const e = $('input', {id: `${c.id}-${i}-${j}`, value: c.done ? m[1] : '', ariaLabel: `${b.cols[j]}, row ${i + 1}`}); e.setAttribute('autocomplete', 'off'); ins.push([e, m[1]]); return $('td', {}, e); }))));
    const norm = s => s.trim().toLowerCase().replace(/["'\s]/g, '');
    const go = $('button', {}, 'Check'); go.onclick = () => { let bad = 0; ins.forEach(([e, a]) => { const ok = norm(e.value) === norm(a); e.className = ok ? 'good' : 'bad'; bad += !ok; });
      msg.className = 'msg ' + (bad ? 'no' : 'ok'); msg.innerHTML = bad ? `${bad} to fix. Go line by line and write only what changed.` : `Right. <span class="why">${inl(b.why || '')}</span>`; if (!bad) c.win(); else c.miss?.(); }; c.answer = () => ins.forEach(([e, a]) => e.value = a);
    return [prose(b.text), b.code && $('pre', {innerHTML: `<code>${hi(b.code)}</code>`}), $('div', {className: 'scroll'}, t), $('div', {className: 'row'}, go), msg]; },
  match(d, b, c) { const msg = $('p', {className: 'msg', role: 'status'}), sel = [], right = b.mix.map(i => b.pairs[i][1]);
    const g = $('div', {className: 'pairs'}, b.pairs.flatMap(([l, r], i) => { const s = $('select', {id: `${c.id}-${i}`, ariaLabel: 'Match for ' + l}, $('option', {value: ''}, 'Choose…'), right.map(x => $('option', {value: x}, x.replace(/`/g, '')))); if (c.done) s.value = r; sel.push([s, r]); return [$('div', {innerHTML: inl(l)}), s]; }));
    const go = $('button', {}, 'Check'); go.onclick = () => { const bad = sel.filter(([s, r]) => { const w = s.value !== r; s.className = w ? 'bad' : 'good'; return w; }).length; msg.className = 'msg ' + (bad ? 'no' : 'ok'); msg.textContent = bad ? `${bad} of ${sel.length} not matched yet.` : 'All matched.'; if (!bad) c.win(); else c.miss?.(); }; c.answer = () => sel.forEach(([s, r]) => s.value = r);
    return [prose(b.text), g, $('div', {className: 'row'}, go), msg]; },
  term(d, b, c) { let i = 0; const log = $('div'), goal = $('div', {className: 'goal'}), inp = $('input', {id: c.id, ariaLabel: 'Command', autocapitalize: 'off', spellcheck: false}), msg = $('p', {className: 'msg', role: 'status'}); inp.setAttribute('autocomplete', 'off');
    const f = $('form', {}, '>', inp, $('button', {className: 'go'}, 'Enter')); let miss = 0;
    const next = () => { if (i >= b.steps.length) { goal.textContent = 'Done. You ran the whole sequence.'; f.hidden = true; return true; } goal.textContent = `${i + 1} of ${b.steps.length}: ${b.steps[i][0]}`; };
    f.onsubmit = e => { e.preventDefault(); const v = inp.value.trim(); if (!v) return; const [, re, o, model] = b.steps[i]; const ok = new RegExp('^(?:' + re + ')$').test(v.replace(/\s+/g, ' '));
      log.append($('div', {}, '> ' + v)); if (ok) { if (o) log.append($('div', {}, o)); i++; miss = 0; msg.textContent = ''; if (next()) c.win(); } else { miss++; log.append($('div', {}, 'Not the command for this step.')); msg.className = 'msg no'; msg.textContent = miss > 1 ? 'The command is: ' + model : 'Try once more. After the next miss you will see it.'; } inp.value = ''; };
    next(); return [prose(b.text), $('div', {className: 'term'}, log, goal, f), msg]; },
  prompt(d, b, c) { const ta = $('textarea', {className: 'plain', id: c.id, value: c.get() ?? b.start, ariaLabel: 'Prompt', oninput: () => c.set(ta.value)}), out = $('pre', {className: 'out'}), msg = $('p', {className: 'msg', role: 'status'}), go = $('button', {}, window.CLASS ? 'Copy prompt' : 'Send to Claude');
    if (window.CLASS) { const box = $('div'), rep = $('textarea', {className: 'plain', id: c.id + '-reply', ariaLabel: 'Reply from the AI'}); go.onclick = () => copy(ta.value, go, box);
      return [prose(b.text), ta, $('div', {className: 'row'}, go), box, b.keys && $('label', {}, 'Paste the reply here to check it ', rep), b.keys && $('div', {className: 'row'}, $('button', {onclick: () => checkKeys(b, rep.value, msg)}, 'Check the reply')), msg]; }
    sampleP.then(s => { if (!s) { go.disabled = true; msg.textContent = 'Live prompts need this page opened in Claude while signed in. The rest of the lesson works without it.'; } });
    go.onclick = async () => { const s = await sampleP; go.disabled = true; out.textContent = 'Thinking…'; msg.textContent = '';
      try { const r = await s(ta.value, {cache: false, onText: ({text}) => out.textContent = text}); out.textContent = r.text;
        if (b.keys) checkKeys(b, r.text, msg); }
      catch (e) { out.textContent = ''; msg.className = 'msg no'; msg.textContent = 'No reply: ' + (e.message || e.code || 'try again later'); } go.disabled = false; };
    return [prose(b.text), ta, $('div', {className: 'row'}, go), out, msg]; },
  sql(d, b, c) { const out = $('div', {className: 'scroll'}), ed = editor(c.id, c.get() ?? (b.start || ''), c.set, 'SQL query'), go = $('button', {'data-run': 1}, 'Run query'), msg = $('p', {className: 'msg', role: 'status'});
    c.answer = () => sb.hidden = false; const sol = $('pre', {hidden: true, className: 'sol'}, b.solution), sb = $('button', {className: 'alt', hidden: !c.done, onclick: () => sol.hidden = !sol.hidden}, 'Show one answer');
    const hints = $('ul', {className: 'hints all'}), hb = $('button', {className: 'alt', hidden: !b.hints?.length, onclick: () => { hints.replaceChildren(...b.hints.map(h => $('li', {innerHTML: inl(h)}))); hb.hidden = true; }}, 'Hint');
    go.onclick = () => busy(go, async () => { const r = await SQL(b.db, ed.value), w = await SQL(b.db, b.solution); sqlTable(out, r); const ok = !r.error && JSON.stringify(r.rows) === JSON.stringify(w.rows);
      msg.className = 'msg ' + (ok ? 'ok' : 'no'); msg.textContent = ok ? 'That answers the question.' : r.error ? 'The database refused it. Read the message.' : `Not yet. The answer has ${w.rows.length} row${w.rows.length === 1 ? '' : 's'} and ${w.cols.length} column${w.cols.length === 1 ? '' : 's'}, in a set order if the question gives one.`; if (ok) c.win(); else c.miss?.(ed.value); });
    return [prose(b.text), ed.el, $('div', {className: 'row'}, go, !c.test && hb, !c.test && sb), msg, hints, out, sol].filter(Boolean); },
  widget(d, b) { const w = $('div', {className: 'w'}); try { window.WIDGETS[b.name](w, b.opt || {}, $); } catch (e) { w.textContent = 'This part could not load.'; } return [prose(b.text), w]; },
  plan(d, b, c) { const ta = $('textarea', {className: 'plain', id: c.id, value: c.get() || '', ariaLabel: 'Your plan', oninput: () => c.set(ta.value)}), msg = $('p', {className: 'msg', role: 'status'}), wrap = $('div', {className: 'planw'}, ta), after = $('p', {hidden: true, innerHTML: inl(b.after || 'Your words can be different. Check two things: is every part covered, and are the steps in the right order?')});
    const open = () => { wrap.classList.add('two'); wrap.append($('div', {}, $('p', {}, $('strong', {}, 'One good plan')), $('ol', {}, b.steps.map(t => $('li', {innerHTML: inl(t)}))))); after.hidden = false; msg.textContent = ''; };
    if (c.done) open(); const go = $('button', {onclick: () => { if (ta.value.split('\n').filter(l => l.trim()).length < Math.min(3, b.steps.length)) { msg.className = 'msg no'; msg.textContent = 'Write at least three steps first. A rough try is fine.'; return; } open(); c.win(); }}, 'Compare with a good plan');
    return [prose(b.text), wrap, $('div', {className: 'row'}, go), after, msg]; },
  walk(d, b, c) { let i = 0; const L = b.code.split('\n'), seen = $('table', {className: 'vars'}), out = $('pre', {className: 'out'}), msg = $('p', {className: 'said', role: 'status'}, 'Nothing has run yet.'), code = $('ol', {className: 'walk'}, L.map(l => $('li', {innerHTML: hi(l) || ' '}))), first = b.steps.some(s => s.vars.length);
    const go = $('button', {onclick: () => { if (i >= b.steps.length) { i = 0; out.textContent = ''; } const s = b.steps[i++]; [...code.children].forEach((l, j) => l.className = j === s.line - 1 ? 'on' : ''); code.querySelector('.on')?.scrollIntoView({block: 'nearest'}); if (s.out) out.textContent += s.out + '\n'; out.scrollTop = out.scrollHeight; msg.innerHTML = inl(s.say); if (first) seen.replaceChildren($('tr', {}, s.vars.map(v => $('th', {}, v[0]))), $('tr', {}, s.vars.map(v => $('td', {}, v[1])))); go.textContent = i < b.steps.length ? 'Next step' : 'Watch it again'; if (i === b.steps.length) c.win(); }}, 'Next step');
    return [prose(b.text), code, first && seen, $('div', {className: 'row'}, go), msg, out].filter(Boolean); },
  do(d, b, c) { const g = JSON.parse(c.get() || '{}'); return [prose(b.text), $('ul', {className: 'ticks'}, b.items.map((t, i) => $('li', {}, $('label', {}, $('input', {type: 'checkbox', id: `${c.id}-${i}`, checked: !!g[i], onchange: e => { g[i] = e.target.checked; c.set(JSON.stringify(g)); }}), $('span', {innerHTML: inl(t)})))))]; }
};

// ---------- weekly test, results and practice days ----------
// S.tests: finished tests {at, days, items: [{id, ok, mine, skip}], extra: {topic: {text, blocks}}}. S.cur: the one being taken.
const topicOf = id => TOPICS.find(t => t.id === id.split('.')[0]);
const itemOf = id => { const t = topicOf(id); return t && [...t.learn, ...t.practice, ...t.easy, ...t.test].find(b => b.id === id); };
function grade(test) { const m = new Map(); for (const it of test.items) { const t = topicOf(it.id); if (!t) continue; const g = m.get(t) || {t, right: 0, n: 0}; g.n++; g.right += it.ok ? 1 : 0; m.set(t, g); }
  return [...m.values()].map(g => ({...g, level: g.right === g.n ? 'strong' : g.right ? 'shaky' : 'weak'})).sort((a, b) => a.right / a.n - b.right / b.n || a.t.day - b.t.day); }
// Newest result for each topic, with how many tests ago it was asked.
function levels() { const m = new Map(); (S.tests || []).forEach((x, i) => grade(x).forEach(g => m.set(g.t, {level: g.level, i}))); return m; }
const shaky = () => [...levels()].filter(([t, x]) => t.day <= 28 && x.level !== 'strong').map(([t]) => t);
const doneDays = () => DAYS.filter(isDone).map(d => d.n);
function due() { const seen = new Set((S.tests || []).flatMap(t => t.days)), fresh = doneDays().filter(n => !seen.has(n)), last = S.tests?.at(-1);
  const old = last && Date.now() - last.at > 7 * 864e5; return {fresh, first: !last, ready: last ? fresh.length >= 7 || (old && fresh.length > 0) : fresh.length >= 4, wait: Math.max(1, (last ? 7 : 4) - fresh.length)}; }
function makeTest() { const {fresh} = due(), lv = levels(), n = (S.tests || []).length, asked = {}; (S.tests || []).forEach((t, i) => t.items.forEach(x => asked[x.id] = i + 1));
  const least = pool => [...pool].sort((a, b) => (asked[a.id] || 0) - (asked[b.id] || 0)), neu = TOPICS.filter(t => fresh.includes(t.day) && !lv.has(t));
  const rank = {weak: 0, shaky: 1, strong: 2}, old = [...lv].sort(([, a], [, b]) => rank[a.level] - rank[b.level] || a.i - b.i), first = [], second = [];
  for (const t of neu.slice(0, 9)) { const e = least(t.easy.length ? t.easy : t.test); first.push(e[0].id); second.push(least(t.test).find(b => b !== e[0]).id); }
  // Weak and shaky topics always come back, and easier while they are weak. Strong ones are refreshed in turn.
  const back = old.filter(([, x]) => x.level !== 'strong').slice(0, 5), keep = old.filter(([, x]) => x.level === 'strong').slice(0, Math.max(2, 4 - back.length));
  for (const [t, x] of back) { const e = least(t.easy.length ? t.easy : t.test); first.push(e[0].id); second.push((x.level === 'weak' && t.easy.length > 1 ? e[1] : least(t.test).find(b => b !== e[0])).id); }
  for (const [t] of keep) second.push(least(t.test)[0].id);
  return {no: n + 1, days: neu.length > 9 ? fresh.filter(d => !neu.slice(9).some(t => t.day === d)) : fresh, items: [...first, ...second].map(id => ({id}))}; }
const answerText = b => b.opts ? b.opts.find(o => o.ok).t : b.type === 'fill' ? b.code.replace(/\[\[(.*?)\]\]/g, (_, x) => x.split('||')[0].trim()) : b.type === 'order' ? b.lines.join('\n') : b.solution;
const isCode = b => b.type !== 'quiz';
const answerEl = (b, t) => isCode(b) ? $('pre', {innerHTML: `<code>${hi(t)}</code>`}) : $('p', {innerHTML: inl(t)});
// ---------- one screen: a top row, one column, a bottom row with one main button ----------
const link = (href, t, cls = '') => $('a', {href, className: 'link ' + cls}, t);
const act = (t, f) => $('button', {type: 'button', onclick: f}, t);
const bars = (n, cls) => $('div', {className: 'bars', ariaHidden: 'true'}, Array.from({length: n}, (_, i) => $('i', {className: cls(i)})));
// Long lines of code get a slightly smaller letter, so that they fit without scrolling sideways.
function squeeze(e) { e.style.removeProperty('--fs'); const x = e.className === 'ed' ? e.querySelector('.z') : e, full = e.className === 'ed' ? 18 : 17, w = e.className === 'ed' ? e.clientWidth - 52 : e.clientWidth; if (x.scrollWidth > w && w > 0) e.style.setProperty('--fs', Math.max(14, Math.floor(full * w / x.scrollWidth * 10) / 10 - .1) + 'px'); }
// o: exit, mid, label, title, kids, back, acts, main (elements for the right end), cls, id
function view(o) { const sec = $('section', {id: o.id || '', className: 'scr ' + (o.cls || '')}, o.title && $('h1', {tabIndex: -1, innerHTML: inl(o.title)}), (o.kids || []).flat().filter(Boolean));
  topBar.replaceChildren($('div', {className: 'left'}, link(o.exit || '#start', 'Exit'), o.term && $('button', {type: 'button', className: 'tb', onclick: () => window.openTerm()}, byId('drawer').hidden ? 'Terminal' : 'Close terminal')), o.mid || $('span'), $('span', {className: 'label'}, o.label || ''));
  main.className = 'col'; main.replaceChildren(sec); const acts = (o.acts || []).filter(Boolean);
  foot.replaceChildren(...[acts.length && $('div', {className: 'acts'}, acts), $('div', {className: 'end'}, o.back && act('Back', o.back), $('span', {className: 'gapp'}), o.side, o.main)].filter(Boolean)); foot.hidden = !acts.length && !o.main && !o.back && !o.side;
  sec.querySelectorAll('pre:not(.out,.ed pre),.walk,.ed').forEach(squeeze);
  main.scrollTop = 0; sec.querySelector('h1')?.focus({preventScroll: true}); return sec; }
const page = (title, intro, ...kids) => view({title, label: '', kids: [intro && prose(intro), ...kids.flat()], cls: 'long'});
// Takes what a block drew apart: its main button and its other actions go to the bottom row.
function pull(els) { els = els.filter(Boolean); const i = els.findIndex(e => e.classList?.contains('row')); let go = null; const acts = [];
  if (i >= 0) for (const b of [...els.splice(i, 1)[0].children]) if (!go && b.tagName === 'BUTTON' && !b.classList.contains('alt')) go = b; else { b.classList.remove('alt'); acts.push(b); }
  const t = els.find(e => e.classList?.contains('term')); if (t && !go) { const f = t.querySelector('form'); f.lastChild.hidden = true; go = $('button', {type: 'button', onclick: () => f.requestSubmit()}, 'Enter'); }
  if (go) { go.id = 'go'; go.className = 'main'; }
  const o = els.findIndex(e => e.classList?.contains('out')), m = els.findIndex(e => e.classList?.contains('msg')); if (o > m && m >= 0) els.splice(m, 0, els.splice(o, 1)[0]);
  if (els[0]?.tagName === 'DIV' && !els[0].className) { els[0].className = 'task'; if (!els[0].childNodes.length) els.shift(); }
  return {els, go, acts}; }
const list = a => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a.at(-1);
function testPage() {
  if (!S.cur) { const {fresh, first, ready, wait} = due();
    if (!fresh.length) return view({title: 'Weekly test', label: 'Test', kids: [$('p', {}, S.tests?.length ? 'You have been tested on everything you have finished. Do the next lesson, then come back.' : 'Finish day 1 first. Then there is something to test.')], main: $('a', {className: 'main', href: '#start'}, 'Go to the next lesson')});
    const t = makeTest(), names = [...new Set(t.items.map(x => topicOf(x.id)))].map(x => x.name), again = names.filter(n => [...levels()].some(([k]) => k.name === n)), title = first ? 'Check-up' : 'Weekly test';
    const go = $('button', {className: 'main', id: 'go', onclick: () => { S.cur = {...t, start: Date.now()}; saveTests(); route(); }}, 'Start');
    const covers = () => view({title: 'What it covers', label: 'Test', kids: [$('ul', {className: 'names'}, names.map(n => $('li', {}, n + (again.includes(n) ? ' (again, so that you keep it)' : ''))))], back: testPage, main: go});
    return view({title, label: 'Test', kids: [$('p', {}, `${t.items.length} questions, about ${Math.round(t.items.length * 1.7 / 5) * 5} minutes. It finds the topics that need more work, and then builds a practice day for exactly those.${ready ? '' : ` It is due after ${wait} more finished day${wait > 1 ? 's' : ''}, but you can take it now.`}`),
      prose('- There are no hints, and your first answer counts. Gaps and order questions give you 2 tries, code gives you 3.\n- **Do not look things up and do not guess.** If you do not know, press "I do not know this yet". That is a useful answer: it puts the topic into your practice.\n- You see the right answer after each question. You can stop and go on later.')], acts: [act('What it covers', covers)], main: go}); }
  const cur = S.cur; cur.items = cur.items.filter(x => itemOf(x.id)); const i = cur.items.findIndex(x => x.ok === undefined); if (i < 0) return finishTest();
  const it = cur.items[i], t = topicOf(it.id), b = itemOf(it.id), tries = {fill: 2, order: 2, code: 3, sql: 3}[b.type] || 1; let left = tries;
  const after = $('div', {className: 'after', role: 'status'}), skip = act('I do not know this yet', () => settle(false, '', true)), tally = $('span', {}, tries > 1 ? `${tries} tries` : '');
  const settle = (ok, mine, skipped) => { if (it.ok !== undefined) return; it.ok = ok; if (!ok) { it.mine = (mine || '').slice(0, 1500); if (skipped) it.skip = 1; } saveTests(); body.inert = true; body.classList.add('past');
    after.replaceChildren(...[$('h3', {className: ok ? 'good' : 'bad'}, ok ? 'Right' : skipped ? 'Good to know. This is how it works:' : 'Not right yet. This is how it works:'), !ok && answerEl(b, answerText(b)), b.why && $('p', {innerHTML: inl(b.why)})].filter(Boolean));
    const nx = $('button', {className: 'main', id: 'next', onclick: () => route()}, i + 1 < cur.items.length ? 'Next question' : 'See the result'); foot.replaceChildren($('div', {className: 'end'}, $('span', {className: 'gapp'}), nx)); nx.focus({preventScroll: true}); after.scrollIntoView({block: 'nearest'}); };
  const c = {id: 'test', test: true, done: false, get: () => undefined, set: () => {}, win: () => settle(true), miss: mine => { left--; if (left < 1) settle(false, mine); else tally.textContent = `${left} ${left > 1 ? 'tries' : 'try'} left`; }};
  const {els, go, acts} = pull(B[b.type]({n: 'test'}, b.type === 'predict' ? {...b, type: 'quiz'} : b, c).slice(0, b.type === 'predict' ? -2 : undefined)), body = $('div', {className: 'body'}, els);
  view({id: 's-test', title: b.title || NAMES[b.type], label: `Test, ${i + 1} of ${cur.items.length}`, mid: bars(cur.items.length, j => j === i ? 'now' : j < i ? 'y' : ''), kids: [body, after], acts, side: $('div', {className: 'acts'}, tally, skip), main: go}); if (!worker) boot(); }
function finishTest() { const c = S.cur; (S.tests ??= []).push({at: Date.now(), days: c.days, items: c.items}); S.cur = null; saveTests(); location.hash = '#result-' + S.tests.length; }
const focus = test => grade(test).filter(g => g.level !== 'strong').slice(0, 3);
function resultPage(n, part) { const test = S.tests?.[n - 1]; if (!test) return testPage(); const G = grade(test), F = focus(test), right = test.items.filter(x => x.ok).length, more = G.filter(g => g.level !== 'strong').length - F.length, wrong = test.items.filter(x => !x.ok), title = n === 1 ? 'Your check-up' : `Weekly test ${n}`, home = `#result-${n}`;
  const said = {strong: 'Strong', shaky: 'Shaky', weak: 'Needs work'};
  if (part === 'wrong') return view({title: 'What went wrong', label: 'Result', cls: 'long', back: () => location.hash = home, kids: [$('div', {className: 'parts'}, wrong.map(x => { const b = itemOf(x.id); return $('details', {}, $('summary', {}, `${topicOf(x.id).name}: ${b.title || NAMES[b.type]}`), prose(b.text), b.code && b.opts && $('pre', {innerHTML: `<code>${hi(b.code)}</code>`}), $('p', {className: 'kind'}, x.skip ? 'You did not know this yet' : 'Your answer'), !x.skip && answerEl(b, x.mine || '(empty)'), $('p', {className: 'kind'}, 'Right answer'), answerEl(b, answerText(b)), b.why && $('p', {innerHTML: inl(b.why)})); }))], main: F.length ? $('a', {className: 'main', href: `${home}-plan`}, 'Your practice day') : null});
  if (part === 'plan' && F.length) return view({id: 'plan', title: 'Your practice day', label: 'Result', back: () => location.hash = home, kids: [prose(`It takes about as long as a lesson, or a bit more, and starts at the very beginning of each topic. Your next test asks these topics again, together with the new ones.${more > 0 ? ` ${more} more ${more > 1 ? 'topics' : 'topic'} will come back in that test too.` : ''}`), ...give(test, n, F)], main: $('a', {className: 'main', href: '#practice-' + n}, practiceDone(n) ? 'Open it again' : 'Start the practice day')});
  view({title, label: 'Result', cls: 'long', kids: [prose(`${right} of ${test.items.length} right. ` + (F.length ? `Work on ${list(F.map(g => '**' + g.t.name + '**'))} next.` : 'Every topic is strong. Go on with the next lesson.')),
    $('table', {className: 'marks'}, G.map(g => $('tr', {}, $('td', {}, g.t.name), $('td', {className: g.level}, said[g.level]), $('td', {}, `${g.right} of ${g.n}`))))],
    acts: [wrong.length && link(home + '-wrong', 'What went wrong')], main: $('a', {className: 'main', href: F.length ? home + '-plan' : '#start'}, F.length ? 'Your practice day' : 'Continue')}); }
const known = () => TOPICS.filter(t => doneDays().includes(t.day)).map(t => t.name).join('; ');
const missed = (test, t) => test.items.filter(x => !x.ok && topicOf(x.id) === t).map(x => { const b = itemOf(x.id); return `Question: ${[b.title, b.text, b.opts && b.code].filter(Boolean).join('\n')}\nMy answer: ${x.skip ? '(I did not know)' : x.mine}\nRight answer: ${answerText(b)}`; }).join('\n\n');
function give(test, n, F) { const box = $('div', {className: 'msg', role: 'status'});
  if (window.CLASS) { const b = $('button', {className: 'btn go', id: 'give', onclick: () => copy(tutor(test, F), b, box)}, 'Copy the prompt for any AI');
    return [$('div', {className: 'row'}, b), box, prose('The practice day works without any AI. The prompt is for a tutor on top: it holds your weak topics and your answers. Paste it into the AI of your choice.')]; }
  const made = F.filter(g => test.extra?.[g.t.id]).length, b = $('button', {className: 'btn go', id: 'give', hidden: true}, made ? 'Give it to Claude again' : 'Give this to Claude'); sampleP.then(s => { if (s) b.hidden = false; else box.textContent = 'To let Claude add exercises, open this page in Claude while signed in. The practice day works without it.'; });
  b.onclick = async () => { b.disabled = true; test.extra ??= {}; let ok = 0; const s = await sampleP;
    for (const g of F) { box.className = 'msg'; box.textContent = `Claude is writing practice for "${g.t.name}" (${F.indexOf(g) + 1} of ${F.length})…`; try { const x = await write(s, test, g, m => box.textContent = m); if (x) { test.extra[g.t.id] = x; ok++; } } catch (e) { if (e.code === 'not_granted') { box.textContent = 'You said no to Claude for this page. The practice day works without it.'; b.disabled = false; return; } if (e.code === 'rate_limited') break; } }
    saveTests(); b.disabled = false; if (ok) location.hash = '#practice-' + n; else { box.className = 'msg no'; box.textContent = 'Claude could not add exercises just now. The practice day is ready without them. You can try again later.'; } };
  return [$('div', {className: 'row'}, b), box, prose('**Give this to Claude** sends your wrong answers to Claude, who explains what tripped you up and writes extra exercises for exactly that. It takes about a minute, and each exercise is run in Python before you see it.')]; }
const tutor = (test, F) => `Be my Python tutor. I am a beginner in a 50-day course and I have just taken a test. Help me understand these topics, not memorise them.

My weak topics, weakest first: ${F.map(g => g.t.name).join('; ')}

What I have learned so far (use nothing else): ${known()}

What I got wrong:

${F.map(g => `## ${g.t.name}\n${missed(test, g.t)}`).join('\n\n')}

How to teach me:
1. Take one topic at a time. Begin by saying in one or two sentences what my wrong answers show that I misunderstand.
2. Explain it in very small steps, with a tiny example and real numbers, as if I had never seen it.
3. Then give me one exercise at a time, and wait for my answer: first predict what a 3 to 5 line program prints, then fill a gap, then repair a mistake, then write 3 to 6 lines myself.
4. If I am wrong, give me a hint and not the solution. Make the next exercise easier. If I am right twice in a row, make it a little harder.
5. For each exercise, ask me which clue in the question told me what to use (if, elif, for, while, return), and why each line stands at its indentation.
6. Finish each topic with one new question that mixes it with an earlier topic. Then go on to the next.

Start with the first topic now. Keep every message short.`;
async function write(s, test, g, say) { const t = g.t, prompt = `You write extra practice for one weak topic of a beginner in a Python course. They are a true beginner: baby steps, short sentences, plain English, tiny programs.

Topic: ${t.name}
How the course explains it:
${t.learn[0].text}

They may use ONLY these topics: ${known()}

What they got wrong:
${missed(test, t)}

Reply with one JSON object and nothing else:
{"text": "...", "exercises": [ ... ]}
"text": at most 120 words of Markdown. Say what their answers show they mix up, then explain it step by step with one tiny traced example. Speak to them as "you". No praise.
"exercises": exactly 5, from easy to normal, about everyday things, none copied from above:
1 and 2: {"type":"predict","title":"...","code":"3 to 6 lines that print something","wrong":["a likely wrong output","another one"],"why":"one or two sentences"}
3: {"type":"fill","title":"...","text":"the goal in one sentence","code":"a short program with 2 or 3 gaps written as [[answer]]"}
4 and 5: {"type":"code","title":"...","text":"the task; give the exact names to use","start":"starter code","tests":[["what is checked","assert ..."]],"hints":["a hint, not the solution"],"solution":"..."}
Rules: programs run as they are, without input(), files, imports or random. The tests run after the program and can use its names. Use 2 or 3 tests that include an edge case. The starter must fail at least one test.`;
  for (let k = 0; k < 2; k++) { const {text} = await s(prompt, {cache: false}); let j; try { j = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)); } catch { continue; } say(`Checking the exercises for "${t.name}" in Python…`);
    const blocks = []; for (const x of (Array.isArray(j.exercises) ? j.exercises : []).slice(0, 6)) { const b = await sound(x).catch(() => null); if (b) blocks.push({...b, id: `${t.id}.c${blocks.length}`}); }
    if (blocks.length >= 2 && typeof j.text === 'string') return {text: j.text.slice(0, 2500), blocks}; } return null; }
// Nothing that Claude writes is shown before Python has confirmed it.
async function sound(x) { const str = v => typeof v === 'string' ? v : '', b = {type: x.type, title: str(x.title).slice(0, 90), text: str(x.text)}, code = str(x.code);
  if (x.type === 'predict') { const r = await py({code}), out = r.out?.trim(); if (!r.ok || !out || out.length > 300) return null; const w = [...new Set((x.wrong || []).map(v => String(v).trim()))].filter(v => v && v !== out).slice(0, 3); if (!w.length) return null; const o = w.map(t => ({t})); o.splice(code.length % (o.length + 1), 0, {t: out, ok: true}); return {...b, text: '', code, opts: o, why: str(x.why), pred: 1}; }
  if (x.type === 'fill') { if (!/\[\[.+?\]\]/.test(code)) return null; const r = await py({code: code.replace(/\[\[(.*?)\]\]/g, (_, v) => v.split('||')[0])}); return r.ok ? {...b, code} : null; }
  if (x.type === 'code') { const tests = (x.tests || []).filter(t => Array.isArray(t) && t.length === 2).map(t => t.map(String)); if (!tests.length) return null; const start = str(x.start), good = await py({code: str(x.solution), tests}); if (!good.ok || good.tests.some(t => !t[1])) return null; const raw = await py({code: start, tests}); if (raw.ok && raw.tests.every(t => t[1])) return null; return {...b, start, tests, hints: (x.hints || []).map(String).slice(0, 3), solution: str(x.solution)}; }
  return null; }
function practiceDay(n) { const test = S.tests?.[n - 1], F = test && focus(test); if (!F?.length) return null; const blocks = [], add = (b, title) => { const key = b.id.replace('.', '-'); blocks.push({...b, ...(b.type === 'text' || b.type === 'run' ? {slot: key} : {key}), title: title ?? b.title}); };
  F.forEach((g, i) => { const t = g.t, x = test.extra?.[t.id], miss = test.items.filter(q => !q.ok && topicOf(q.id) === t);
    blocks.push({type: 'part', slot: 'part' + i, title: t.name, text: `Topic ${i + 1} of ${F.length}, from [day ${t.day}](#day-${t.day}).`}); t.learn.forEach((b, k) => add(b, k ? b.title : 'From the beginning'));
    if (x) blocks.push({type: 'text', slot: 'claude-' + t.id, title: 'What tripped you up', text: x.text, by: 'Claude, from your answers'});
    const easy = g.level === 'weak' ? t.easy.filter(b => !miss.some(q => q.id === b.id)) : []; [...easy, ...t.practice].forEach(b => add(b)); x?.blocks.forEach(b => add(b)); miss.forEach(q => { const b = itemOf(q.id); add(b, 'Once more: ' + (b.title || 'from the test')); }); });
  return {n: 'q' + n, practice: n, title: 'Practice day', blocks, recap: `Say it in one sentence for each topic, without looking: ${F.map(g => g.t.name).join('; ')}. Your next test will ask.`, intro: `Made from your ${n === 1 ? 'check-up' : `test ${n}`}. ${F.length > 1 ? 'Take the topics in this order, and make a break between them.' : ''} It starts very easy on purpose.`}; }
const practiceDone = n => { const d = practiceDay(n); return !d || isDone(d); };
function tips() { const top = Math.max(3, ...doneDays().map(n => n + 1), +S.last || 1), L = DAYS.filter(d => d.tip && d.n <= top);
  view({title: 'When to use what', label: 'Tips', exit: '#menu', cls: 'long', kids: [$('p', {}, 'Read the question, find the clue, pick the tool. This page grows with you: it holds the tips up to the day you are on.'), $('div', {className: 'parts'}, L.map(d => { const e = $('details', {open: d === L.at(-1)}, $('summary', {}, `Day ${d.n}: ${d.title}`), prose(d.tip)); e.setAttribute('name', 'tip'); return e; }))]}); }

// ---------- pages ----------
const today = () => { const last = DAYS[S.last - 1]; return last && !isDone(last) ? last : DAYS.find(d => !isDone(d)) || DAYS[DAYS.length - 1]; };
const plain = s => s.replace(/`|\*\*/g, '');
function home() { const cur = today(), n = DAYS.filter(isDone).length, T = S.tests?.length || 0, D = due(), begun = need(cur).some(b => solved(cur, b.key)) || S.pos?.[cur.n];
  const todo = S.cur ? ['#test', 'Go on with your test'] : T && !practiceDone(T) ? [Object.keys(S.solved['q' + T] || {}).length ? '#practice-' + T : '#result-' + T, 'Your practice day'] : D.ready ? ['#test', D.first ? `Check-up on days 1 to ${Math.max(...D.fresh)}` : 'Your weekly test'] : null;
  topBar.replaceChildren($('b', {}, '50 days of Python'), $('span'), link('#menu', 'Menu')); foot.replaceChildren(); foot.hidden = true; main.className = 'homep';
  main.replaceChildren($('section', {className: 'home'}, $('span', {className: 'day'}, 'Day ' + cur.n), $('h1', {tabIndex: -1}, cur.title), $('p', {}, plain(cur.intro).split(/(?<=[.?!]) (?=[A-Z])/).reduce((a, s) => a.length + s.length < 130 ? (a + ' ' + s).trim() : a, '') || plain(cur.intro)),
      $('div', {className: 'acts'}, todo && $('a', {className: 'main', href: todo[0]}, todo[1]), $('a', {className: todo ? 'link' : 'main', id: 'start', href: '#day-' + cur.n}, `${begun ? 'Continue' : 'Start'}${todo ? ' day ' + cur.n : ''}`))),
    $('div', {className: 'fifty'}, bars(DAYS.length, i => DAYS[i] === cur ? 'now' : isDone(DAYS[i]) ? 'y' : ''), $('div', {}, $('span', {}, `${n} of ${DAYS.length} days finished`), link('#days', 'See all days')))); }
function days() { const cur = today(), n = DAYS.filter(isDone).length;
  view({title: 'All 50 days', label: `${n} of ${DAYS.length} finished`, cls: 'long', kids: [$('div', {className: 'parts'}, STAGES.map((t, i) => { const L = DAYS.filter(d => d.stage === i + 1), e = $('details', {open: L.includes(cur)}, $('summary', {}, t, $('span', {}, `Days ${L[0]?.n} to ${L.at(-1)?.n}`)),
    $('ol', {className: L.length > 9 ? 'many' : ''}, L.map(d => { const k = need(d), m = k.filter(b => solved(d, b.key)).length; return $('li', {className: d === cur ? 'now' : ''}, $('a', {href: '#day-' + d.n}, $('i', {}, String(d.n)), $('span', {}, d.title), $('i', {}, m === k.length ? '✓' : m ? `${m} of ${k.length}` : ''))); }))); e.setAttribute('name', 'part'); return e; }))]}); }
function menu() { const T = S.tests?.length || 0, row = (href, t, x) => $('a', {href}, t, x && $('span', {}, x)), free = $('button', {type: 'button', onclick: () => { S.free = !S.free; local(); menu(); }}, 'Skip exercises while testing', $('span', {}, S.free ? 'On' : 'Off'));
  view({title: 'Menu', label: '', cls: 'long', kids: [$('nav', {className: 'big'}, row('#days', 'All days'), row('#test', S.cur ? 'Go on with your test' : 'Weekly test'), T ? row('#result-' + T, 'Last result') : null, row('#tips', 'Tips', 'When to use what'), row('#labs', 'Labs'), $('button', {type: 'button', onclick: () => window.openTerm()}, 'Terminal'), !window.CLASS && free), window.CLASS && classNote()]}); }
function classNote() { let sure = false; const b = $('button', {className: 'under', onclick: () => { if (!sure) { sure = true; b.textContent = 'Really erase all progress and code? Click again'; return; } try { localStorage.removeItem('py50'); } catch {} location.hash = '#start'; location.reload(); }}, 'Start over');
  return $('p', {className: 'note'}, 'No sign-up. Your progress and code are saved only in this browser, so use the same one each day and do not clear its data. ' + (window.OFFLINE ? 'Keep this file in the same folder too. ' : ''), b); }

// ---------- a lesson: screen 1 is the start, then one block on each screen, then the end ----------
let sub = 0, fromEnd = false; const FREE = ['text', 'tip', 'part', 'widget', 'do'], RERUN = ['run', 'code', 'sql', 'term'];
const base = d => d.practice ? `#practice-${d.practice}` : `#day-${d.n}`;
function resume(d) { const at = S.pos?.[d.n]; if (at) return Math.min(at, d.blocks.length + 1); if (!need(d).some(b => solved(d, b.key)) || isDone(d)) return 0; return 1 + d.blocks.findIndex(b => b.key && !b.opt && !solved(d, b.key)); }
function lesson(d, at) { const N = d.blocks.length + 2, k = Math.max(0, Math.min(N - 1, at ?? resume(d))), b = d.blocks[k - 1], K = need(d); if (!d.practice) S.last = d.n;
  if ((S.pos?.[d.n] || 0) !== k) { (S.pos ??= {})[d.n] = k; if (S.solved[d.n] || k > 1) save(d.n); else local(); }
  const last = fromEnd; fromEnd = false; if (!last) sub = 0; if (!worker) boot();
  const go = (i, end) => { fromEnd = end; const h = `${base(d)}-${i + 1}`; if (location.hash === h) route(); else location.hash = h; };
  const next = () => go(k + 1), prev = k ? () => go(k - 1, true) : null, frame = {mid: bars(N, j => j === k ? 'now' : j < k ? 'y' : ''), exit: d.practice ? '#start' : '#days', term: true};
  const cont = $('button', {type: 'button', className: 'main', id: 'cont', onclick: next}, k ? 'Continue' : 'Start');
  // Text that is too long for one screen becomes several.
  const read = (title, kids, o) => { const sec = view({...frame, title, kids, ...o, back: () => sub ? (sub--, show()) : prev?.(), main: o.main || cont}), box = sec.querySelector('.task'), all = [...box.children], pages = [[]]; if (!k) foot.querySelector('.end button').hidden = !0;
    const room = main.clientHeight - parseFloat(getComputedStyle(main).paddingTop) - 16 - box.offsetTop + sec.offsetTop; let h = 0; box.classList.add('measure');
    all.forEach((e, i) => { const t = e.offsetHeight + 18; if (h && h + t > room) { const p = pages.at(-1), keep = p.length > 1 && /:$/.test(p.at(-1).textContent.trim()) ? [p.pop()] : []; pages.push(keep); h = keep.reduce((a, x) => a + x.offsetHeight + 18, 0); } pages.at(-1).push(e); h += t; });
    box.classList.remove('measure'); if (last) sub = pages.length - 1; const act0 = cont.onclick, end = o.main || cont, more = $('button', {type: 'button', className: 'main', id: 'cont', onclick: () => { sub++; show(); }}, 'Continue');
    const show = () => { sub = Math.min(sub, pages.length - 1); box.replaceChildren(...pages[sub]); const e = foot.querySelector('.end'); e.lastChild.replaceWith(sub < pages.length - 1 ? more : end); if (!k) e.firstChild.hidden = !sub; sec.firstChild.focus({preventScroll: true}); }; show(); };
  if (!k) return read(d.title, [$('div', {className: 'task', innerHTML: md(d.intro)})], {id: 's-intro', label: d.practice ? `${K.length} exercises` : `Day ${d.n}, about ${d.mins} minutes`});
  if (!b) { const l = K.filter(x => !solved(d, x.key)), nxt = d.practice ? DAYS.find(x => !isDone(x)) : DAYS[d.n], name = d.practice ? 'Practice' : `Day ${d.n}`, test = !l.length && !d.practice && due().ready; if (!l.length) { S.pos[d.n] = 0; save(d.n); }
    const A = (href, t, main) => $('a', {className: main ? 'main' : 'link', href}, t), nextDay = main => nxt ? A('#day-' + nxt.n, `Go to day ${nxt.n}`, main) : A('#start', 'See all 50 days', main);
    return read(l.length ? `${l.length} exercise${l.length > 1 ? 's' : ''} left today` : `${name} is done`, [$('div', {className: 'task', innerHTML: md(d.recap)})], {id: 's-fin', label: 'What you learned', side: l.length || test ? nextDay() : null, main: l.length ? $('button', {type: 'button', className: 'main', onclick: () => go(1 + d.blocks.indexOf(l[0]))}, 'Go to the next unsolved one') : test ? A('#test', due().first ? 'Take the check-up' : 'Take the weekly test', true) : nextDay(true)}); }
  const key = b.key || b.slot, label = $('span'), title = b.title || NAMES[b.type] || '', mark = () => { const ok = b.key && S.solved[d.n]?.[b.key]; label.className = ok ? 'ok' : ''; label.textContent = (b.from ? `Warm-up from day ${b.from}` : b.part || NAMES[b.type] || '') + (ok ? ok === 2 ? ', solved with help' : ', solved' : ''); }; mark();
  if (['text', 'tip', 'part'].includes(b.type)) return read(title, [b.by && $('p', {className: 'kind'}, b.by), $('div', {className: 'task', innerHTML: md(b.text)})], {id: 's-' + key, cls: b.type, label, acts: b.type === 'part' ? [] : [askButton(d, b, title)]});
  let state = 'work', wrong = 0, shown = false;
  const c = {id: `d${d.n}-${key}`, done: !!b.key && solved(d, b.key), get: () => S.code[d.n]?.[key], set: v => { (S.code[d.n] ??= {})[key] = v; save(d.n); }, miss: () => { if (++wrong > 1) help.hidden = false; },
    win: (how = 1) => { if (shown) how = 2; const was = S.solved[d.n]?.[b.key]; if (b.key && was !== 1 && was !== how) { (S.solved[d.n] ??= {})[b.key] = how; save(d.n); } mark(); help.hidden = true; if (how === 1 || shown) to('next'); else to('work'); }};
  const help = act('Show answer', () => { shown = !['code', 'sql'].includes(b.type); c.answer?.(); help.hidden = true; if (go1 && shown) { const m = main.querySelector('.msg'); m.className = 'msg'; m.textContent = `This is the answer. Read it, then press ${go1.textContent}.`; } }); help.hidden = true;
  const {els, go: go1, acts} = pull(B[b.type](d, b, c)), pass = act(b.opt || !b.key ? 'Skip' : 'Next', next), again = act('Run again', () => go1.click());
  if (go1 && b.type === 'code' && /\b(bug|fix|repair|broken|mistake)/i.test(b.title)) go1.textContent = 'Run the program';
  const to = s => { state = s; main.firstChild.classList?.toggle('next', s === 'next'); acts.forEach(e => e.classList.toggle('off', s === 'next' && /^(Hint|Checks|Hide checks|Show the plan|Fill the gaps|Start again)$/.test(e.textContent))); const open = !go1 || s === 'next', had = document.activeElement === go1; if (go1) go1.hidden = open; cont.hidden = !open; cont.disabled = !(FREE.includes(b.type) || s === 'next' || (b.key && solved(d, b.key))); again.hidden = !(go1 && open && RERUN.includes(b.type) && b.type !== 'term');
    pass.hidden = !(s === 'work' && !(!go1 && !cont.disabled) && (!b.key || b.opt || solved(d, b.key) || S.free)); if (open && had) cont.focus({preventScroll: true}); };
  // A block without a key is finished once its main button has done its work.
  if (go1 && !b.key) { const f = go1.onclick; go1.onclick = async e => { await f(e); if (b.type !== 'explain' || main.querySelector('.answer')?.childNodes.length) to('next'); }; }
  if (b.type === 'explain') els.at(-1).className = 'answer';
  if (b.type === 'plan' && c.done) state = 'next';
  const sec = view({...frame, id: 's-' + key, cls: 'work t-' + b.type, title, label, kids: els, back: () => go(k - 1, true), acts: [...acts, help, again, askButton(d, b, title), pass], main: $('div', {className: 'mainb'}, go1, cont)});
  to(c.done && !RERUN.includes(b.type) || state === 'next' ? 'next' : 'work');
  sec.addEventListener('input', () => { if (state === 'next' && RERUN.includes(b.type)) to('work'); });
  if (sec.querySelector('.aid')?.childNodes.length) sec.querySelector('.aid').scrollTop = 0; }
const LABS = [['sql', 'SQL lab', 'Query a small shop database.'], ['sort', 'Sorting lab', 'Step through four sorts and count the work.'], ['struct', 'Structures lab', 'Push, enqueue, link and branch.'], ['cpu', 'CPU lab', 'Step a tiny processor through its cycle.'], ['bits', 'Number lab', 'Flip bits and read them three ways.'], ['truth', 'Logic lab', 'Type an expression, get its truth table and circuit cost.'], ['sched', 'Scheduling lab', 'Compare three ways to share one processor.'], ['wave', 'Sampling lab', 'Drag the sample rate and bit depth, and see what is lost.'], ['net', 'Network lab', 'Send packets over a bad connection.'], ['fit', 'Line fitting lab', 'Move a line until the error is small.'], ['neuron', 'Neuron lab', 'Set weights and watch one neuron decide.']];
function labs(pick) { const k = LABS.find(l => l[0] === pick);
  if (!k) return view({title: 'Labs', label: '', exit: '#menu', cls: 'long', kids: [$('nav', {className: 'big small'}, LABS.map(l => $('a', {href: '#lab-' + l[0]}, l[1], $('span', {}, l[2]))))]});
  const box = $('div', {className: 'w'}); view({title: k[1], label: 'Lab', exit: '#labs', cls: 'work', kids: [$('p', {}, k[2]), box]}); window.WIDGETS[k[0]](box, {}, $); }
function route() { const h = location.hash, L = h.match(/^#labs?(?:-(\w+))?$/), R = h.match(/^#(result|practice)-(\d+)(?:-(\w+))?$/), m = h.match(/^#day-(\d+)(?:-(\d+))?$/), d = m && DAYS[m[1] - 1]; byId('ask').close();
  if (L) return labs(L[1]); if (R) { const p = R[1] === 'practice' && practiceDay(+R[2]); return p ? lesson(p, R[3] ? R[3] - 1 : undefined) : resultPage(+R[2], R[3]); }
  if (d) return lesson(d, m[2] ? m[2] - 1 : undefined); (({'#test': testPage, '#tips': tips, '#days': days, '#menu': menu})[h] || home)(); }
addEventListener('hashchange', () => { if (!DAYS?.length) return; route(); });
const load = f => window.OFFLINE ? Promise.resolve(OFFLINE[f]) : fetch(f + '.json').then(r => r.json());
Promise.all([load('days'), load('topics')]).then(async ([j, t]) => { DAYS = j; TOPICS = t; await Promise.race([Promise.all(['600 48px Inter', '19px Inter', '19px "JetBrains Mono"'].map(f => document.fonts.load(f))), new Promise(r => setTimeout(r, 1500))]).catch(() => {}); route(); cloud().catch(() => {}); }).catch(() => { main.innerHTML = '<p class="wrap">The lessons did not load. Reload the page.</p>'; });
}
