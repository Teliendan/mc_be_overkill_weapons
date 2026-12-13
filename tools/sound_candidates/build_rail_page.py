"""Audition page for the Railgun and Charging Station candidates (after process_rail.py):
    python -B mods/overkill_weapons/tools/sound_candidates/build_rail_page.py
writes temp/overkill_weapons/rail_sounds/audition.html (audio embedded; a game simulation of one shot cycle)."""
import base64
import html
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[4] / "temp" / "overkill_weapons" / "rail_sounds"
meta = json.loads((ROOT / "candidates" / "candidates.json").read_text(encoding="utf-8"))
GROUPS = [
    ("R-charge", "charge: once when you start holding use (the bar fills over 2 s)"),
    ("R-ready", "ready: once when fully charged"),
    ("R-hum", "hum: a 1.1 s segment every second while you hold it charged"),
    ("R-shot", "shot: on release when charged"),
    ("R-cancel", "cancel: released early, slot switched or drowned"),
    ("S-insert", "station insert: the gun goes into the Charging Station"),
    ("S-remove", "station remove: the gun is taken out"),
    ("S-full", "station full: the gun in the station is fully charged"),
]
audio = {m["id"]: base64.b64encode((ROOT / m["file"]).read_bytes()).decode() for m in meta}


def opts(group):
    return "".join(f"<option>{m['id']}</option>" for m in meta if m["group"] == group)


def row(m):
    pr = m["probe"]
    fl = f" <b class=warn>[{', '.join(m['flags'])}]</b>" if m["flags"] else ""
    return (f'<div class="row"><span class="id">{m["id"]}</span> <audio controls preload="none" src="{m["file"]}"></audio>'
            f'<div class="meta">MOSS seed {m.get("seed", "?")}, window {m["window"]} | {pr["dur"]} s | peak {pr["peak_db"]} dBFS, '
            f'rms {pr["rms_db"]} dBFS{fl}</div></div>')


body = []
for g, label in GROUPS:
    body.append(f"<h3>{html.escape(label)}</h3>")
    body.extend(row(m) for m in meta if m["group"] == g)
sim = (f'<div class="seq"><b>One shot cycle</b><br>charge <select id="c">{opts("R-charge")}</select> ready <select id="r">{opts("R-ready")}</select> '
       f'hum <select id="h">{opts("R-hum")}</select> shot <select id="s">{opts("R-shot")}</select> cancel <select id="x">{opts("R-cancel")}</select> '
       f'hold <input id="hold" type="number" value="4" step="0.5" min="0.5" style="width:3em"> s '
       f'<button onclick="cycle(false)">charge and fire</button> <button onclick="cycle(true)">release early (1 s)</button> '
       f'<button onclick="stopAll()">stop</button></div>')
page = f"""<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>Railgun: sound audition</title>
<style>body{{font:15px/1.4 system-ui,sans-serif;max-width:60em;margin:1em auto;padding:0 1em;background:#1b1b1f;color:#ddd}}
h3{{margin:1.4em 0 .3em;color:#9cf}} .row{{margin:.5em 0;padding:.4em .6em;background:#25252b;border-radius:4px}}
.id{{display:inline-block;width:6em;font-weight:bold;color:#fc6}} .meta{{font-size:12px;color:#999}} .warn{{color:#f66}}
.seq{{background:#2a2a40;padding:.6em;border-radius:4px;margin:.6em 0;position:sticky;top:0;z-index:2}} audio{{height:28px;vertical-align:middle}}
button,select,input{{font:inherit}}</style></head><body>
<h1>Railgun and Charging Station: sound audition</h1>
<p>Our own takes (MOSS-SoundEffect, generated on this PC). Pick one per group; the cycle player plays the charge at 0 s, the ready
chime at 2 s, a hum every second while held, then the shot (or the cancel at 1 s for an early release).
Master volume <input type="range" id="vol" min="0" max="1" step="0.05" value="0.8"></p>
{sim}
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
  if (!bufs[id]) {{ const b = atob(AUDIO[id]), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i);
    bufs[id] = await ctx.decodeAudioData(u.buffer); }}
  return bufs[id];
}}
function at(b, t) {{ const s = ctx.createBufferSource(); s.buffer = b; s.connect(master); s.start(t); live.push(s); }}
function stopAll() {{ live.forEach(s => {{ try {{ s.stop(); }} catch (e) {{}} }}); live = []; }}
async function cycle(early) {{
  await init(); stopAll();
  const v = k => document.getElementById(k).value, t0 = ctx.currentTime + 0.15;
  at(await buf(v('c')), t0);
  if (early) {{ at(await buf(v('x')), t0 + 1); return; }}
  const hold = Math.max(2, parseFloat(v('hold')));
  at(await buf(v('r')), t0 + 2);
  for (let t = 3; t < hold; t += 1) at(await buf(v('h')), t0 + t);
  at(await buf(v('s')), t0 + hold);
}}
</script></body></html>
"""
(ROOT / "audition.html").write_text(page, encoding="utf-8", newline="\n")
print(ROOT / "audition.html", round(len(page) / 1024), "KB")
