"""Railgun and Charging Station sounds: original synthesis, one sound palette for all of them (docs/AUDIO.md).

    python -I mods/overkill_weapons/tools/make_rail_sounds.py --audition   every palette's takes + the audition page
                                                                           (temp/overkill_weapons/rail_sounds/)
    python -I mods/overkill_weapons/tools/make_rail_sounds.py              the picked takes into overkill_weapons_rp/sounds/okw/
    python -I mods/overkill_weapons/tools/make_rail_sounds.py --check      rebuild in scratch, exit 1 if a shipped file differs

Owner 2026-12-13 (second round): the MOSS takes had "too much static", sounded "more like an error than a gun", and the
actions did not belong together. So every sound here comes from ONE voice, the coil of the gun:
  - the coil hum: a low tone (palette root f0, 84-112 Hz, a multiple of 4 Hz so its sub-octave also repeats every 0.5 s)
    with a few harmonics, a quiet sub-octave and a soft whine an integer
    number of octaves/partials above it, slowly pulsing; a brighter, higher version of it while charging
  - the coil's metal: a struck steel body (a handful of inharmonic modes), for latches, the shot's ring and the station
  - almost no noise: only millisecond transients (the shot's snap, the slide of the gun into the station)
The sounds, in the order a player meets them:
  charge   the hum spinning up: pitch rises an octave and a half to 2 f0, the whine and the brightness open up (2 s,
           played as four 0.6 s segments every 0.5 s, so an early release leaves at most half a second of it)
  ready    a short steel latch with a low thump, and the hum drops to the deeper charged tone (0.6 s)
  hum      the charged hum: deep, steady, pulsing slowly (0.6 s segment every 0.5 s while held)
  shot     a sharp snap, a falling discharge zap, a deep boom with a short low air thud, the coils ringing out while
           the whine drains away
  cancel   power-down: the hum falls in pitch and dies (0.5 s)
  insert   a short metal slide, a clunk, a latch click, then the hum blips up (charging starts)
  remove   the latch clicks open, the hum blips down, a clunk, the slide out: insert played backwards in spirit
  full     the station's soft "done": the charged hum swelling with two whine notes (a rising third)
Three palettes (takes 1-3) give each sound in three voices: 1 warm (soft round tone), 2 electric (squarer tone, more
whine), 3 heavy (lower root, darker). Every take of one palette belongs together.

Deterministic: fixed seeds, ffmpeg with bitexact flags (docs/local-audio.md), so a rerun gives the same bytes. Mono 48 kHz.
"""
import argparse
import base64
import html
import json
import shutil
import subprocess
import sys
import wave
from pathlib import Path

import numpy as np

SR = 48000
WORKSPACE = Path(__file__).resolve().parents[3]
MOD = WORKSPACE / 'mods' / 'overkill_weapons'
TARGET = MOD / 'overkill_weapons_rp' / 'sounds' / 'okw'
AUDITION = WORKSPACE / 'temp' / 'overkill_weapons' / 'rail_sounds'
SCRATCH = WORKSPACE / 'temp' / 'overkill_weapons' / 'rail_sound_build'

STEP = 0.5   # s between charge and hum segments (rail_rules.js CHARGE_STEP, HUM_EVERY: 10 ticks)
SEG = 0.6    # s per segment: STEP plus a 0.1 s linear crossfade with the next copy
FADE = SEG - STEP
CHARGE = 2.0  # s (rail_rules.js CHARGE_TICKS)
CHARGE_SEGMENTS = round(CHARGE / STEP)

PALETTES = {
    # root f0 (a multiple of 4 Hz: the root and its sub-octave repeat every 0.5 s, so hum copies line up), tone shape, whine partial and level, pulse Hz and
    # depth, steel modes (Hz, level, decay s)
    1: dict(name='warm', f0=112, shape='soft', whine=8, whine_level=0.05, pulse=4, depth=0.12,
            modes=[(182, 1.0, 0.30), (437, 0.6, 0.20), (806, 0.4, 0.14), (1313, 0.25, 0.09)]),
    2: dict(name='electric', f0=112, shape='square', whine=12, whine_level=0.09, pulse=8, depth=0.18,
            modes=[(238, 1.0, 0.26), (589, 0.7, 0.18), (1112, 0.45, 0.12), (1874, 0.3, 0.08)]),
    3: dict(name='heavy', f0=84, shape='saw', whine=10, whine_level=0.045, pulse=2, depth=0.10,
            modes=[(131, 1.0, 0.38), (318, 0.7, 0.26), (592, 0.45, 0.17), (961, 0.3, 0.11)]),
}
GAIN = 0.16  # the voice's level: the charged hum sits near -22 dBFS RMS
# The root sits at 84-112 Hz, not lower: a weak device's speaker (the target, AGENTS.md) plays nothing near 50 Hz. Root a
# little down, harmonics 2-4 a little up.
ROOT_LEVEL = 0.8
LOW_BOOST = 1.3
SUB = 0.35  # a sub-octave under the root: weight on good speakers, nothing lost on small ones


def t_axis(dur):
    return np.arange(int(round(dur * SR))) / SR


def phase_of(freq):
    return np.cumsum(freq) / SR


def voice(freq, bright, p, whine_level=None):
    """The coil: harmonics of `freq` (array, Hz) shaped by the palette, `bright` (array 0..1) opening the upper ones,
    plus the whine partial following the pitch."""
    ph = phase_of(freq)
    out = np.zeros_like(freq)
    for k in range(1, 17):
        if p['shape'] == 'soft':
            base = [1, 0.6, 0.45, 0.3, 0.18, 0.1][k - 1] if k <= 6 else 0
        elif p['shape'] == 'square':
            base = 1 / k if k % 2 else 0
        else:
            base = 1 / k
        if not base:
            continue
        roll = np.exp(-(k - 1) * (1.25 - 1.05 * bright))
        if k == 1:
            base *= ROOT_LEVEL
        elif k <= 4:
            base *= LOW_BOOST
        alias = (k * freq < SR / 2 - 2000).astype(float)
        out += base * roll * alias * np.sin(2 * np.pi * k * ph)
    out += SUB * np.sin(np.pi * ph)  # half the root's phase: the sub-octave
    w = p['whine_level'] if whine_level is None else whine_level
    out += w * (0.4 + 0.6 * bright) * 3 * np.sin(2 * np.pi * p['whine'] * ph)
    return out


def pulse(t, p, depth=None):
    d = p['depth'] if depth is None else depth
    return 1 - d * (0.5 - 0.5 * np.cos(2 * np.pi * p['pulse'] * t))


def strike(t, p, at, level, scale=1.0, decay=1.0, rng=None):
    """The steel body struck at time `at`: decaying modes, a 2 ms click to start them."""
    out = np.zeros_like(t)
    on = t >= at
    tt = t[on] - at
    for f, lv, dec in p['modes']:
        out[on] += lv * np.exp(-tt / (dec * decay)) * np.sin(2 * np.pi * f * scale * tt)
    click = np.exp(-tt / 0.002) * np.sin(2 * np.pi * 3200 * scale * tt)
    out[on] += 0.5 * click
    return level * out


def thump(t, at, f_from, f_to, level, decay=0.12):
    """A falling low thud; its 2nd and 3rd harmonics carry it on small speakers (a tablet cannot play 50 Hz)."""
    out = np.zeros_like(t)
    on = t >= at
    tt = t[on] - at
    freq = f_to + (f_from - f_to) * np.exp(-tt / 0.04)
    ph = 2 * np.pi * np.cumsum(freq) / SR
    out[on] = (np.sin(ph) + 0.5 * np.sin(2 * ph) + 0.25 * np.sin(3 * ph)) * np.exp(-tt / decay)
    return level * out


def lowpass(x, cutoff):
    a = np.exp(-2 * np.pi * cutoff / SR)
    y = np.empty_like(x)
    acc = 0.0
    for i, s in enumerate(x):
        acc = (1 - a) * s + a * acc
        y[i] = acc
    return y


def bandnoise(rng, n, lo, hi):
    x = rng.standard_normal(n)
    return lowpass(x, hi) - lowpass(x, lo)


def fades(x, fade_in, fade_out):
    """Linear fades in seconds (linear: two identical copies crossfading sum to the signal)."""
    x = x.copy()
    a, b = int(round(fade_in * SR)), int(round(fade_out * SR))
    if a:
        x[:a] *= np.linspace(0, 1, a, endpoint=False)
    if b:
        x[-b:] *= np.linspace(1, 0, b)
    return x


# ------------------------------------------------------------------------------------------------------------ sounds
def hum_body(dur, p):
    t = t_axis(dur)
    f = np.full_like(t, float(p['f0']))
    return GAIN * voice(f, np.full_like(t, 0.8), p) * pulse(t, p)


def charge_sweep(p):
    """The whole 2 s spin-up plus the crossfade tail (cut into segments by `charge_segments`)."""
    t = t_axis(CHARGE + FADE)
    x = np.minimum(t / CHARGE, 1.0)
    f = p['f0'] * 0.7 * (2 / 0.7) ** (x ** 0.85)
    bright = 0.15 + 0.85 * x ** 1.3
    level = 0.45 + 0.55 * x
    rate = 3 + 13 * x  # the flutter speeds up as it spins up
    flutter = 1 - 0.12 * (0.5 - 0.5 * np.cos(2 * np.pi * np.cumsum(rate) / SR))
    sweep = GAIN * level * flutter * voice(f, bright, p, whine_level=p['whine_level'] * 1.4)
    return fades(sweep, 0.03, FADE)


def charge_segments(p):
    sweep = charge_sweep(p)
    segs = []
    n_step, n_fade = int(STEP * SR), int(FADE * SR)
    for k in range(CHARGE_SEGMENTS):
        seg = sweep[k * n_step:k * n_step + n_step + n_fade].copy()
        if k:
            seg[:n_fade] *= np.linspace(0, 1, n_fade, endpoint=False)
        if k < CHARGE_SEGMENTS - 1:
            seg[-n_fade:] *= np.linspace(1, 0, n_fade)
        segs.append(seg)
    return segs


def ready(p):
    t = t_axis(SEG)
    body = hum_body(SEG, p) * np.minimum(1.0, 0.6 + t / 0.25)  # settles into the hum
    body = fades(body, FADE, FADE)
    latch = strike(t, p, 0.0, GAIN * 0.9, scale=1.5, decay=0.6)
    low = thump(t, 0.0, 2.2 * p['f0'], p['f0'], GAIN * 1.6, decay=0.15)
    flare = GAIN * 0.35 * np.minimum(1, t / 0.008) * np.exp(-t / 0.12) * np.sin(2 * np.pi * p['whine'] * p['f0'] * 1.25 * t)
    return body + latch + low + flare


def hum(p):
    return fades(hum_body(SEG, p), FADE, FADE)


def shot(p, rng):
    t = t_axis(1.5)
    snap = np.zeros_like(t)
    n = int(0.012 * SR)
    snap[:n] = bandnoise(rng, n, 1800, 7000) * np.exp(-t[:n] / 0.003)
    zf = 120 + 1700 * np.exp(-t / 0.035)  # the discharge zap falling
    zap = voice(zf, np.full_like(t, 0.9), p, whine_level=0) * np.exp(-t / 0.07)
    boom = thump(t, 0.0, 1.25 * p['f0'], 0.4 * p['f0'], 1.0, decay=0.35)
    ring = strike(t, p, 0.005, 0.45, scale=1.0, decay=1.2)
    n_air = int(0.35 * SR)
    air = np.zeros_like(t)
    air[:n_air] = bandnoise(rng, n_air, 150, 1200) * np.exp(-t[:n_air] / 0.07)  # the air pushed out: a short low thud
    drain_f = p['whine'] * p['f0'] * (0.35 + 0.65 * np.exp(-t / 0.25))
    drain = 0.12 * np.sin(2 * np.pi * np.cumsum(drain_f) / SR) * np.exp(-t / 0.3)
    mix = 0.9 * snap + 0.6 * zap + 1.0 * boom + 0.5 * air + ring + drain
    return fades(mix, 0.0, 0.2)


def cancel(p):
    t = t_axis(0.5)
    x = t / 0.5
    f = p['f0'] * 1.6 * (0.35 / 1.6) ** (x ** 0.7)
    body = GAIN * 1.1 * voice(f, 0.7 * (1 - x), p) * (1 - x) ** 1.5
    relay = strike(t, p, 0.0, GAIN * 0.35, scale=2.0, decay=0.25)
    return fades(body + relay, 0.01, 0.05)


def blip(t, p, at, dur, f_from, f_to, level):
    out = np.zeros_like(t)
    on = (t >= at) & (t < at + dur)
    tt = t[on] - at
    x = tt / dur
    f = f_from * (f_to / f_from) ** x
    env = np.sin(np.pi * x) ** 1.5
    out[on] = level * env * voice(f, 0.3 + 0.3 * x, p)
    return out


def insert(p, rng):
    t = t_axis(0.75)
    slide = np.zeros_like(t)
    n = int(0.16 * SR)
    slide[:n] = bandnoise(rng, n, 400, 1600) * np.sin(np.pi * np.arange(n) / n) * 0.18
    clunk = strike(t, p, 0.15, 0.8) + thump(t, 0.15, 160, 70, 0.6, decay=0.06)
    latch = strike(t, p, 0.27, 0.35, scale=2.6, decay=0.15)
    up = blip(t, p, 0.32, 0.4, 0.6 * p['f0'], 1.2 * p['f0'], 1.4)
    return fades(slide + clunk + latch + up, 0.005, 0.05)


def remove(p, rng):
    t = t_axis(0.75)
    latch = strike(t, p, 0.0, 0.35, scale=2.6, decay=0.15)
    down = blip(t, p, 0.03, 0.3, 1.2 * p['f0'], 0.5 * p['f0'], 1.2)
    clunk = strike(t, p, 0.22, 0.6, scale=1.04) + thump(t, 0.22, 150, 75, 0.45, decay=0.05)
    slide = np.zeros_like(t)
    a, n = int(0.3 * SR), int(0.16 * SR)
    slide[a:a + n] = bandnoise(rng, n, 400, 1600) * np.sin(np.pi * np.arange(n) / n) * 0.18
    return fades(latch + down + clunk + slide, 0.005, 0.05)


def full(p):
    t = t_axis(1.0)
    swell = hum_body(1.0, p) / GAIN * np.sin(np.pi * np.minimum(t / 1.0, 1.0)) * 0.9
    notes = np.zeros_like(t)
    for at, ratio in ((0.05, 1.0), (0.3, 1.25)):  # a rising major third on the whine
        on = t >= at
        tt = t[on] - at
        f = p['whine'] * p['f0'] * ratio
        notes[on] += 0.35 * np.minimum(1, tt / 0.008) * np.exp(-tt / 0.25) * (np.sin(2 * np.pi * f * tt) + 0.3 * np.sin(4 * np.pi * f * tt))
    return fades(swell + notes, 0.01, 0.1)


# ------------------------------------------------------------------------------------------------------------- files
# Sound files per group: (group, file stem) -> builder(palette, rng) -> signal or list of segments. Levels: the
# weapon sounds keep the voice's absolute level (they play over one another); the shot and the station sounds are
# peak-normalised.
GROUPS = ['charge', 'ready', 'hum', 'shot', 'cancel', 'insert', 'remove', 'full']
PEAK = {'shot': -3.0, 'insert': -6.0, 'remove': -6.0, 'full': -8.0}
FILES = {  # group -> shipped file stems (charge: one per segment)
    'charge': [f'railgun_charge_{k}' for k in range(CHARGE_SEGMENTS)], 'ready': ['railgun_ready'], 'hum': ['railgun_hum'],
    'shot': ['railgun_shot'], 'cancel': ['railgun_cancel'], 'insert': ['station_insert'], 'remove': ['station_remove'],
    'full': ['station_full'],
}
# Palette per group. PROVISIONAL (2026-12-13): palette 1 everywhere until the owner's audition pick, so the game plays our
# own sounds meanwhile instead of vanilla stand-ins.
PICKS = {g: 1 for g in GROUPS}


def build(group, palette):
    p = PALETTES[palette]
    rng = np.random.default_rng(1000 * palette + GROUPS.index(group))
    make = {'charge': lambda: charge_segments(p), 'ready': lambda: ready(p), 'hum': lambda: hum(p),
            'shot': lambda: shot(p, rng), 'cancel': lambda: cancel(p), 'insert': lambda: insert(p, rng),
            'remove': lambda: remove(p, rng), 'full': lambda: full(p)}[group]
    out = make()
    segs = out if isinstance(out, list) else [out]
    if group in PEAK:
        segs = [s / (np.max(np.abs(s)) + 1e-12) * 10 ** (PEAK[group] / 20) for s in segs]
    for s in segs:
        assert np.max(np.abs(s)) < 0.99, (group, palette, 'clips')
    return segs


def write_ogg(path, signal):
    wav = path.with_suffix('.wav')
    with wave.open(str(wav), 'wb') as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(np.round(np.clip(signal, -1, 1) * 32767).astype('<i2').tobytes())
    subprocess.run(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', '-i', str(wav), '-fflags', '+bitexact',
                    '-flags:a', '+bitexact', '-map_metadata', '-1', '-c:a', 'libvorbis', '-q:a', '5', '-ac', '1',
                    str(path)], check=True)
    wav.unlink()


def db(x):
    return round(20 * np.log10(max(x, 1e-9)), 1)


def audition():
    shutil.rmtree(AUDITION, ignore_errors=True)
    AUDITION.mkdir(parents=True)
    meta = []
    for group in GROUPS:
        for palette in PALETTES:
            segs = build(group, palette)
            files = []
            for k, s in enumerate(segs):
                name = f'{group}_{palette}' + (f'_{k}' if len(segs) > 1 else '') + '.ogg'
                write_ogg(AUDITION / name, s)
                files.append(name)
            preview = files[0]
            if group == 'charge':  # the whole spin-up as one file for the list
                preview = f'charge_{palette}_whole.ogg'
                write_ogg(AUDITION / preview, charge_sweep(PALETTES[palette]))
            joined = np.concatenate(segs)
            meta.append({'group': group, 'palette': palette, 'files': files, 'preview': preview,
                         'dur': round(sum(len(s) for s in segs) / SR - (len(segs) - 1) * FADE, 2),
                         'peak': db(np.max(np.abs(joined))), 'rms': db(np.sqrt(np.mean(joined ** 2)))})
    page(meta)
    print(AUDITION / 'audition.html')


LABELS = {
    'charge': 'charge: the hum spins up while you hold (2 s, four segments)',
    'ready': 'ready: the latch, the hum drops to the charged tone',
    'hum': 'hum: charged, every 0.5 s while you keep holding',
    'shot': 'shot: on release when charged',
    'cancel': 'cancel: power-down (released early, slot switched)',
    'insert': 'station: gun put in (then it charges)',
    'remove': 'station: gun taken out',
    'full': 'station: gun fully charged',
}


def page(meta):
    audio = {}
    for m in meta:
        for f in m['files'] + [m['preview']]:
            audio[f] = base64.b64encode((AUDITION / f).read_bytes()).decode()
    rows = []
    for group in GROUPS:
        rows.append(f'<h3>{html.escape(LABELS[group])}</h3>')
        for m in (m for m in meta if m['group'] == group):
            p = PALETTES[m['palette']]
            rows.append(f'<div class="row"><span class="id">{group} {m["palette"]}</span> <span class="pal">{p["name"]}</span> '
                        f'<button onclick="one(\'{m["preview"]}\')">play</button> '
                        f'<span class="meta">{m["dur"]} s, peak {m["peak"]} dBFS, rms {m["rms"]} dBFS</span></div>')
    sel = ''.join(f'<label>{g} <select id="p_{g}">' + ''.join(f'<option value="{k}">{k}</option>' for k in PALETTES) + '</select></label> '
                  for g in GROUPS)
    files = {f'{m["group"]}_{m["palette"]}': m['files'] for m in meta}
    doc = f"""<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>Railgun: sound audition (round 2)</title>
<style>body{{font:15px/1.4 system-ui,sans-serif;max-width:62em;margin:1em auto;padding:0 1em;background:#1b1b1f;color:#ddd}}
h3{{margin:1.2em 0 .3em;color:#9cf}} .row{{margin:.35em 0;padding:.35em .6em;background:#25252b;border-radius:4px}}
.id{{display:inline-block;width:7em;font-weight:bold;color:#fc6}} .pal{{display:inline-block;width:5.5em;color:#aaa}}
.meta{{font-size:12px;color:#888;margin-left:.6em}} .seq{{background:#2a2a40;padding:.6em;border-radius:4px;margin:.6em 0;position:sticky;top:0;z-index:2}}
button,select,input{{font:inherit}} label{{white-space:nowrap;margin-right:.4em}}</style></head><body>
<h1>Railgun and Charging Station: sound audition, round 2</h1>
<p>All sounds are synthesized from one voice, the gun's coil: a low hum, a soft whine above it, and the steel body of
the coils for latches and rings. Each sound comes in three palettes: <b>1 warm</b>, <b>2 electric</b>, <b>3 heavy</b>.
One palette belongs together. Pick a palette for everything, or one per sound.</p>
<div class="seq"><b>Game simulation</b> palette for all:
<button onclick="setAll(1)">1 warm</button> <button onclick="setAll(2)">2 electric</button> <button onclick="setAll(3)">3 heavy</button>
&nbsp; volume <input type="range" id="vol" min="0" max="1" step="0.05" value="0.8"><br>{sel}<br>
hold <input id="hold" type="number" value="4" step="0.5" min="2" style="width:3.5em"> s
<button onclick="cycle(0)">charge and fire</button> <button onclick="cycle(1)">release early (1.2 s)</button>
<button onclick="station()">station: insert, charge, full, remove</button> <button onclick="stopAll()">stop</button></div>
{chr(10).join(rows)}
<script>
const AUDIO = {json.dumps(audio)};
const FILES = {json.dumps(files)};
let ctx = null, master = null, bufs = {{}}, live = [];
async function init() {{
  if (!ctx) {{ ctx = new AudioContext(); master = ctx.createGain(); master.connect(ctx.destination); }}
  if (ctx.state === 'suspended') await ctx.resume();
  master.gain.value = document.getElementById('vol').value;
}}
document.getElementById('vol').oninput = e => {{ if (master) master.gain.value = e.target.value; }};
async function buf(f) {{
  if (!bufs[f]) {{ const b = atob(AUDIO[f]), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i);
    bufs[f] = await ctx.decodeAudioData(u.buffer); }}
  return bufs[f];
}}
function at(b, t) {{ const s = ctx.createBufferSource(); s.buffer = b; s.connect(master); s.start(t); live.push(s); }}
function stopAll() {{ live.forEach(s => {{ try {{ s.stop(); }} catch (e) {{}} }}); live = []; }}
function setAll(k) {{ document.querySelectorAll('select').forEach(s => s.value = k); }}
const pick = g => FILES[g + '_' + document.getElementById('p_' + g).value];
async function one(f) {{ await init(); stopAll(); at(await buf(f), ctx.currentTime + 0.05); }}
async function cycle(early) {{
  await init(); stopAll();
  const t0 = ctx.currentTime + 0.15, charge = pick('charge');
  // the game: a charge segment every 0.5 s while charging, ready at 2 s, a hum segment every 0.5 s from 2.5 s
  for (let k = 0; k < charge.length; k++) {{
    if (early && k * 0.5 > 1.2) break;
    at(await buf(charge[k]), t0 + k * 0.5);
  }}
  if (early) {{ at(await buf(pick('cancel')[0]), t0 + 1.2); return; }}
  const hold = Math.max(2, parseFloat(document.getElementById('hold').value));
  at(await buf(pick('ready')[0]), t0 + 2);
  for (let t = 2.5; t < hold; t += 0.5) at(await buf(pick('hum')[0]), t0 + t);
  at(await buf(pick('shot')[0]), t0 + hold);
}}
async function station() {{
  await init(); stopAll();
  const t0 = ctx.currentTime + 0.15;
  at(await buf(pick('insert')[0]), t0);
  at(await buf(pick('full')[0]), t0 + 2.5);
  at(await buf(pick('remove')[0]), t0 + 4.5);
}}
</script></body></html>
"""
    (AUDITION / 'audition.html').write_text(doc, encoding='utf-8', newline='\n')


def ship(directory):
    missing = [g for g, k in PICKS.items() if k is None]
    if missing:
        sys.exit(f'no pick yet for {", ".join(missing)}: run --audition and fill PICKS')
    directory.mkdir(parents=True, exist_ok=True)
    for group, palette in PICKS.items():
        for stem, s in zip(FILES[group], build(group, palette)):
            write_ogg(directory / f'{stem}.ogg', s)


def main():
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument('--audition', action='store_true')
    ap.add_argument('--check', action='store_true')
    args = ap.parse_args()
    if args.audition:
        audition()
        return 0
    shutil.rmtree(SCRATCH, ignore_errors=True)
    try:
        ship(SCRATCH)
        stems = [s for g in GROUPS for s in FILES[g]]
        if args.check:
            bad = [s for s in stems if not (TARGET / f'{s}.ogg').is_file()
                   or (TARGET / f'{s}.ogg').read_bytes() != (SCRATCH / f'{s}.ogg').read_bytes()]
            for s in bad:
                print(f'DIFFERS: {s}.ogg')
            return 1 if bad else 0
        TARGET.mkdir(parents=True, exist_ok=True)
        for s in stems:
            shutil.copyfile(SCRATCH / f'{s}.ogg', TARGET / f'{s}.ogg')
        print(f'{len(stems)} files written to {TARGET}')
        return 0
    finally:
        shutil.rmtree(SCRATCH, ignore_errors=True)


if __name__ == '__main__':
    sys.exit(main())
