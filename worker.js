// Runs Python in a background worker so a runaway loop can be stopped by the page.
let window = self;
console.log = console.error = console.warn = console.info = () => {};
importScripts('lib/brython.min.js', 'lib/brython_stdlib.js');
self.py_out = () => out;
let out = '', SQL = null, asked = false, now = 0;
self.py_need = () => { asked = true; postMessage({id: now, need: true, out}); };
const LIMIT = 40000;
self.py_write = s => { if (out.length < LIMIT) out += s; else throw new Error('Too much output'); };
self.sql_open = () => { const db = new SQL.Database(); return {
  run: (q, p) => { const st = db.prepare(q); try { st.bind(JSON.parse(p)); const rows = []; while (st.step()) rows.push(st.get());
    return JSON.stringify({cols: st.getColumnNames(), rows, changed: db.getRowsModified()}); } finally { st.free(); } },
  script: q => { db.exec(q); } }; };
const PRELUDE = `
import sys, builtins, traceback, io, json as _json, time as _time
from browser import self as _js
class _Out:
    encoding = "utf-8"
    def write(self, s):
        _js.py_write(str(s)); return len(str(s))
    def flush(self): pass
sys.stdout = sys.stderr = _Out()
_files = {}
class _File(io.StringIO):
    def __init__(self, name, mode):
        self._n, self._m = name, mode
        io.StringIO.__init__(self, "" if "w" in mode or "x" in mode else _files.get(name, ""))
        self.name = name
        if "a" in mode: self.seek(0, 2)
        self._keep()
    def _keep(self):
        if "w" in self._m or "a" in self._m or "x" in self._m or "+" in self._m: _files[self._n] = self.getvalue()
    def write(self, t):
        n = super().write(t); self._keep(); return n
    def close(self):
        if not self.closed: self._keep()
        super().close()
    def __enter__(self): return self
    def __exit__(self, *a): self.close()
def _open(name, mode="r", *a, **k):
    name = str(name)
    if name not in _files and "r" in mode: raise FileNotFoundError(f"[Errno 2] No such file or directory: {name!r}")
    return _File(name, mode)
builtins.open = _open
_time.sleep = lambda s: None
_answers = []
class _Need(BaseException): pass
_state = {"checking": False, "need": False}
def _input(prompt=""):
    if _state["checking"]: raise EOFError("the checks call your function, so it must get its values through the brackets, not from input()")
    if not _answers:
        # The page asks the person, then runs the program again from the start with that answer added.
        if not _state["need"]: _js.py_write(str(prompt)); _state["need"] = True; _js.py_need()
        raise _Need()
    a = _answers.pop(0); print(str(prompt) + a); return a
builtins.input = _input
class _Sqlite:
    class Error(Exception): pass
    class IntegrityError(Error): pass
    class OperationalError(Error): pass
    class Row: pass
    class Cursor:
        def __init__(self, r): self._r=[tuple(x) for x in r["rows"]]; self.description=[(c,) for c in r["cols"]]; self.rowcount=r["changed"]; self.lastrowid=None
        def fetchall(self): r=self._r; self._r=[]; return r
        def fetchone(self): return self._r.pop(0) if self._r else None
        def __iter__(self): return iter(self.fetchall())
    class Connection:
        def __init__(self): self._d=_js.sql_open(); self._tx=False
        def _do(self, q, p=()):
            try: return _Sqlite.Cursor(_json.loads(self._d.run(q, _json.dumps(list(p)))))
            except Exception as e:
                m=str(e).replace("Error: ","").replace("JavascriptError: ","")
                raise (_Sqlite.IntegrityError if "constraint" in m else _Sqlite.OperationalError)(m) from None
        def execute(self, q, p=()):
            if q.strip().split()[0].upper() in ("INSERT","UPDATE","DELETE") and not self._tx: self._do("BEGIN"); self._tx=True
            c = self._do(q, p)
            if q.strip()[:6].upper() == "INSERT": c.lastrowid = self._do("SELECT last_insert_rowid()").fetchone()[0]
            return c
        def executemany(self, q, ps):
            for p in ps: self.execute(q, p)
        def executescript(self, q): self._d.script(q)
        def cursor(self): return self
        def commit(self):
            if self._tx: self._do("COMMIT"); self._tx=False
        def rollback(self):
            if self._tx: self._do("ROLLBACK"); self._tx=False
        def close(self): pass
        def __enter__(self): return self
        def __exit__(self, t, *a):
            if t: self.rollback()
            else: self.commit()
    def connect(name): return _Sqlite.Connection()
sys.modules["sqlite3"] = _Sqlite
def _trace(e, src):
    lines, rows, tb = src.split("\\n"), [], e.__traceback__
    while tb:
        c = tb.tb_frame.f_code
        if c.co_filename == "main.py": rows.append((tb.tb_lineno, c.co_name))
        tb = tb.tb_next
    msg = "Traceback (most recent call last):\\n"
    if isinstance(e, SyntaxError):
        msg = f'  File "main.py", line {e.lineno}\\n    {(e.text or "").strip()}\\n'
        rows = []
    if len(rows) > 6: rows = rows[:2] + [None] + rows[-2:]
    for r in rows:
        if r is None: msg += "  ... the same call repeats many times ...\\n"; continue
        n, name = r
        msg += f'  File "main.py", line {n}, in {name}\\n' + (f"    {lines[n-1].strip()}\\n" if 0 < n <= len(lines) else "")
    t = type(e).__name__
    if t == 'JavascriptError' and 'call stack' in str(e): return msg + 'RecursionError: maximum recursion depth exceeded'
    return msg + (f"{t}: {e}" if str(e) else t)
def _begin(src, files, typed, seed):
    _files.clear(); _files.update(_json.loads(files)); _answers[:] = _json.loads(typed); _state["checking"] = _state["need"] = False
    if "random" in src:
        import random; random.seed(seed)
def _run(src, tests, files, typed, seed):
    _begin(src, files, typed, seed)
    ns = {"__name__": "__main__"}
    res = {"ok": True, "error": None, "tests": []}
    try: exec(compile(src, "main.py", "exec"), ns)
    except SystemExit: pass
    except BaseException as e: res["ok"] = False; res["error"] = _trace(e, src)
    if res["ok"]:
        _state["checking"] = True
        ns["OUTPUT"] = _js.py_out(); ns["SOURCE"] = src
        for label, code in _json.loads(tests):
            try: exec(compile(code, "check", "exec"), ns); res["tests"].append([label, True, ""])
            except AssertionError as e: res["tests"].append([label, False, str(e)])
            except BaseException as e: res["tests"].append([label, False, f"{type(e).__name__}: {e}"])
    return _json.dumps(res)
_js.py_run = _run
_repl = {"__name__": "__main__"}
_asks = []
def _snapshot():
    import copy
    memo, snap = {}, {}
    for k, v in _repl.items():
        try: snap[k] = copy.deepcopy(v, memo) if isinstance(v, (list, dict, set)) or type(v).__module__ == "__main__" else v
        except Exception: snap[k] = v
    return snap
def _line(src, mode, files, typed, seed):
    _begin(src, files, typed, seed); err = None
    if "input" in src: _asks.append(1)
    before = _snapshot() if _asks and mode != "file" else None
    try:
        if mode == "file":
            ns = {"__name__": "__main__"}; exec(compile(src, "main.py", "exec"), ns)
        else:
            try: code = compile(src.strip(), "main.py", "eval")
            except SyntaxError: exec(compile(src, "main.py", "exec"), _repl)
            else:
                v = eval(code, _repl)
                if v is not None: _repl["_"] = v; print(repr(v))
    except SystemExit: pass
    except BaseException as e: err = _trace(e, src)
    if _state["need"] and before is not None: _repl.clear(); _repl.update(before)
    return _json.dumps({"ok": err is None, "error": err, "tests": [], "files": dict(_files)})
_js.py_line = _line
`;
let bootError = null;
try { __BRYTHON__.runPythonSource(PRELUDE, 'prelude'); } catch (e) { bootError = String(e.$message || e.message || e); }
postMessage({ready: !bootError, error: bootError});
onmessage = async ({data: m}) => {
  out = ''; asked = false; now = m.id;
  try {
    if (/sqlite3/.test(m.code + JSON.stringify(m.tests)) && !SQL) { importScripts('lib/sql-wasm-inline.js'); SQL = await initSqlJs(); }
    const r = JSON.parse(m.repl ? self.py_line(m.code, m.repl, JSON.stringify(m.files || {}), JSON.stringify(m.typed || []), m.seed || 1) : self.py_run(m.code, JSON.stringify(m.tests || []), JSON.stringify(m.files || {}), JSON.stringify(m.typed || []), m.seed || 1));
    postMessage(asked ? {id: m.id, idle: true} : {id: m.id, out, ...r});
  } catch (e) { postMessage({id: m.id, out, ok: false, error: String(e.$message || e.message || e), tests: []}); }
};
