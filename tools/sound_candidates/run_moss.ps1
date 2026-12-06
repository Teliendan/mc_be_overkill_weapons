# MOSS-SoundEffect takes for the weapon sounds (docs/AUDIO.md); writes temp/overkill_weapons/sounds/raw/. Then process.py, build_page.py.
$env:TORCHDYNAMO_DISABLE='1'; $env:HF_HOME='E:\AI\hf_cache'; $env:HF_HUB_DISABLE_PROGRESS_BARS='1'; $env:TQDM_DISABLE='1'; $env:HF_HUB_OFFLINE='1'; $env:TRANSFORMERS_OFFLINE='1'
$py='E:\AI\audio\venvs\moss_sfx\Scripts\python.exe'; $out=Join-Path $PSScriptRoot '../../../../temp/overkill_weapons/sounds/raw'; New-Item -ItemType Directory -Force "$out/long", "$out/short" | Out-Null
$sw=[Diagnostics.Stopwatch]::StartNew()
& $py E:\AI\scripts\moss_sfx.py --seconds 9 --steps 50 --seed 100 --count 4 --outdir "$out/long" `
 --job chainsaw_run="A small petrol two-stroke chainsaw running at steady high throttle in open air, constant buzzing engine with high chain whine, no starting, no cutting, continuous steady loop-like sound" `
 --job chainsaw_cut="A petrol chainsaw cutting through a wooden log, engine strained and lower under load, chain chattering and ripping wood, continuous steady cutting" `
 --job flame_run="A handheld fuel flamethrower continuously spraying a steady roaring jet of fire, loud constant whooshing roar with soft crackling, no ignition no ending" *> "$out/log_long.txt"
"long: $($sw.Elapsed.TotalSeconds)" | Out-File "$out/timing.txt"
$sw.Restart()
& $py E:\AI\scripts\moss_sfx.py --seconds 5 --steps 50 --seed 200 --count 3 --outdir "$out/short" `
 --job chainsaw_start="A small petrol chainsaw engine revving up from idle to high running speed, quick throttle squeeze, no starter cord, then holding at full rev" `
 --job chainsaw_stop="A petrol chainsaw engine at full revs dropping to idle, throttle released, rev-down, then the engine sputters and stops" `
 --job flame_start="A flamethrower igniting, a sharp whoomph ignition and a rushing whoosh of fire starting up" `
 --job flame_stop="A flamethrower jet cutting off, the roar quickly dying into a short hiss and a few crackles" `
 --job fizz_water="A short wet sputter and fizz of a flame being extinguished by water, quick hissing steam burst" *>> "$out/log_short.txt"
"short: $($sw.Elapsed.TotalSeconds)" | Out-File "$out/timing.txt" -Append
