"""Build audition.html from candidates/candidates.json (+ notes.json). Self-contained: audio is embedded as base64
for the Web Audio simulator (file:// pages cannot fetch local files), and every row also has a plain <audio> player
that references the Ogg by relative path.  Run after process.py:  python -B mods/overkill_weapons/tools/sound_candidates/build_page.py
(writes temp/overkill_weapons/sounds/audition.html)."""
import base64
import html
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[4] / "temp" / "overkill_weapons" / "sounds"  # scratch: raw/, candidates/, audition.html
meta = json.loads((ROOT / "candidates" / "candidates.json").read_text(encoding="utf-8"))
notes = json.loads((ROOT / "notes.json").read_text(encoding="utf-8")) if (ROOT / "notes.json").exists() else {}

SECTIONS = [
    ("Chainsaw", [("C-start", "chainsaw_start (once, rev-up)"), ("C-run", "chainsaw_run (0.6 s segment, every 0.5 s)"),
                  ("C-cut", "chainsaw_cut (0.6 s segment, played instead of run while cutting)"), ("C-stop", "chainsaw_stop (once, rev-down)")]),
    ("Flamethrower", [("F-start", "flame_start (once, ignition)"), ("F-run", "flame_run (0.6 s segment, every 0.5 s)"),
                      ("F-stop", "flame_stop (once, cut-off)"), ("F-fizz", "fizz_water (once, optional)")]),
]

audio = {}
for m in meta:
    audio[m["id"]] = base64.b64encode((ROOT / m["file"]).read_bytes()).decode()


def src_label(m):
    if m["source"] == "MOSS":
        return f"MOSS seed {m.get('seed', '?')}, window {m['window']} of {Path(m['raw']).name}"
    return f"procedural ({Path(m['raw']).name}), window {m['window']}"


def row(m):
    p = m["probe"]
    extra = ""
    if m["kind"] == "run":
        extra = f" | pump nominal {m['pump_nom']} dB, jittered worst {m['pump_jit']} dB"
    else:
        extra = f" | tail {m['tail_rel_db']} dB rel peak" + (" | cut at max length (faded)" if m["cut_by_maxdur"] else "")
    fl = f" <b class=warn>[{', '.join(m['flags'])}]</b>" if m["flags"] else ""
    sim = ""
    if m["kind"] == "run":
        sim = f' <button onclick="simRun(\'{m["id"]}\', \'{m["group"][0]}\')">game sim 4 s</button>'
    return (f'<div class="row" id="r-{m["id"]}"><span class="id">{m["id"]}</span> '
            f'<audio controls preload="none" src="{m["file"]}"></audio>{sim}'
            f'<div class="meta">{html.escape(src_label(m))} | {p["dur"]} s | peak {p["peak_db"]} dBFS, rms {p["rms_db"]} dBFS{extra}{fl}</div>'
            f'<div class="note">{html.escape(notes.get(m["id"], ""))}</div></div>')


def seqpanel(letter, name, has_cut):
    def opts(g, none=False):
        o = '<option value="">(none)</option>' if none else ""
        return o + "".join(f'<option>{m["id"]}</option>' for m in meta if m["group"] == g)
    cut = ""
    if has_cut:
        cut = f'cut <select id="{letter}-cut">{opts(letter + "-cut", True)}</select> from <input id="{letter}-cutat" type="number" value="2" step="0.5" min="0" style="width:3em"> s '
    return (f'<div class="seq"><b>Full sequence, {name}</b><br>start <select id="{letter}-start">{opts(letter + "-start", True)}</select> '
            f'run <select id="{letter}-run">{opts(letter + "-run")}</select> {cut}'
            f'stop <select id="{letter}-stop">{opts(letter + "-stop", True)}</select> hold <input id="{letter}-hold" type="number" value="4" step="0.5" min="1" style="width:3em"> s '
            f'first run segment at <select id="{letter}-first"><option value="0">0 s (with start)</option><option value="0.5">0.5 s</option></select> '
            f'<button onclick="seq(\'{letter}\')">play</button> <button onclick="stopAll()">stop</button></div>')


body = []
for wname, groups in SECTIONS:
    letter = groups[0][0][0]
    body.append(f"<h2>{wname}</h2>")
    body.append(seqpanel(letter, wname, letter == "C"))
    for g, label in groups:
        body.append(f"<h3>{label}</h3>")
        if notes.get("_" + g):
            body.append(f'<p class="pick">{html.escape(notes["_" + g])}</p>')
        body.extend(row(m) for m in meta if m["group"] == g)

page = f"""<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><title>Overkill weapons: sound audition</title>
<style>
body{{font:15px/1.4 system-ui,sans-serif;max-width:60em;margin:1em auto;padding:0 1em;background:#1b1b1f;color:#ddd}}
h2{{border-bottom:1px solid #555;margin-top:2em}} h3{{margin:1.4em 0 .3em;color:#9cf}}
.row{{margin:.5em 0;padding:.4em .6em;background:#25252b;border-radius:4px}} .id{{display:inline-block;width:5.5em;font-weight:bold;color:#fc6}}
.meta{{font-size:12px;color:#999}} .note{{font-size:13px;color:#bdb}} .warn{{color:#f66}} .pick{{background:#2c3a2c;padding:.4em .6em;border-radius:4px;font-size:13px}}
.seq{{background:#2a2a40;padding:.6em;border-radius:4px;margin:.6em 0;position:sticky;top:0;z-index:2}} audio{{height:28px;vertical-align:middle}}
button,select,input{{font:inherit}} .top{{background:#3a3320;padding:.6em;border-radius:4px;font-size:13px}}
</style></head><body>
<h1>Overkill weapons: sound audition</h1>
<div class="top">{html.escape(notes.get("_intro", ""))}</div>
<p>Master volume <input type="range" id="vol" min="0" max="1" step="0.05" value="0.8"> Game sim = Web Audio: one copy every 500 ms with random +-50 ms jitter
(like 10-tick timing), optional start sound at t=0 and stop sound at the end of the hold. Run segments are 0.6 s with 0.1 s equal-power fades.
If the sim buttons are silent, reload the page once (browsers need a click before audio starts). Plain players use the Ogg files by relative path.</p>
{chr(10).join(body)}
<script>
const AUDIO = {json.dumps(audio)};
let ctx = null, master = null, bufs = {{}}, live = [];
async function init() {{
  if (!ctx) {{ ctx = new AudioContext(); master = ctx.createGain(); master.connect(ctx.destination); }}
  if (ctx.state === 'suspended') await ctx.resume();
  master.gain.value = document.getElementById('vol').value;
}}
document.getElementById('vol').oninput = e => {{ if (master) master.gain.value = e.target.value; }};
async function buf(id) {{
  if (!id) return null;
  if (!bufs[id]) {{
    const bin = atob(AUDIO[id]), u = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    bufs[id] = await ctx.decodeAudioData(u.buffer);
  }}
  return bufs[id];
}}
function at(b, t) {{
  if (!b) return;
  const s = ctx.createBufferSource(); s.buffer = b; s.connect(master); s.start(t); live.push(s);
}}
function stopAll() {{ live.forEach(s => {{ try {{ s.stop(); }} catch (e) {{}} }}); live = []; }}
async function runTrain(b, from, to, t0, jitter = true) {{
  for (let k = 0; ; k++) {{
    let t = from + k * 0.5; if (t >= to) break;
    if (k > 0 && jitter) t += (Math.random() * 2 - 1) * 0.05;
    at(b, t0 + Math.max(t, 0));
  }}
}}
async function simRun(id, letter) {{
  await init(); stopAll();
  const st = document.getElementById(letter + '-start').value, sp = document.getElementById(letter + '-stop').value;
  const t0 = ctx.currentTime + 0.15, hold = 4;
  at(await buf(st), t0);
  await runTrain(await buf(id), 0, hold, t0);
  at(await buf(sp), t0 + hold);
}}
async function seq(l) {{
  await init(); stopAll();
  const g = k => document.getElementById(l + '-' + k);
  const t0 = ctx.currentTime + 0.15, hold = parseFloat(g('hold').value), first = parseFloat(g('first').value);
  at(await buf(g('start').value), t0);
  const cutId = g('cut') ? g('cut').value : '', cutAt = g('cutat') ? parseFloat(g('cutat').value) : 1e9;
  const run = await buf(g('run').value), cut = await buf(cutId);
  for (let k = 0; ; k++) {{
    let t = first + k * 0.5; if (t >= hold) break;
    if (k > 0) t += (Math.random() * 2 - 1) * 0.05;
    at(cut && t >= cutAt ? cut : run, t0 + Math.max(t, 0));
  }}
  at(await buf(g('stop').value), t0 + hold);
}}
</script></body></html>
"""
(ROOT / "audition.html").write_text(page, encoding="utf-8", newline="\n")
print("audition.html", round(len(page) / 1024), "KB")
