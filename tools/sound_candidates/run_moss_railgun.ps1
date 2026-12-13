# MOSS-SoundEffect takes for the Railgun and the Charging Station (docs/AUDIO.md); writes temp/overkill_weapons/rail_sounds/raw/.
$env:TORCHDYNAMO_DISABLE='1'; $env:HF_HOME='E:\AI\hf_cache'; $env:HF_HUB_DISABLE_PROGRESS_BARS='1'; $env:TQDM_DISABLE='1'; $env:HF_HUB_OFFLINE='1'; $env:TRANSFORMERS_OFFLINE='1'
$py='E:\AI\audio\venvs\moss_sfx\Scripts\python.exe'; $out=Join-Path $PSScriptRoot '../../../../temp/overkill_weapons/rail_sounds/raw'; New-Item -ItemType Directory -Force "$out/long", "$out/short" | Out-Null
$sw=[Diagnostics.Stopwatch]::StartNew()
& $py E:\AI\scripts\moss_sfx.py --seconds 9 --steps 50 --seed 400 --count 3 --outdir "$out/long" `
 --job rail_hum="A charged electromagnetic gun idling at full power, a steady low electric hum with a faint high capacitor whine, continuous steady loop-like sound, no clicks" *> "$out/log_long.txt"
"long: $($sw.Elapsed.TotalSeconds)" | Out-File "$out/timing.txt"
$sw.Restart()
& $py E:\AI\scripts\moss_sfx.py --seconds 5 --steps 50 --seed 500 --count 4 --outdir "$out/short" `
 --job rail_charge="An electromagnetic railgun charging up, a rising electric whine climbing in pitch over two seconds with crackling capacitors, then holding steady" `
 --job rail_ready="A short bright electronic ready chime of a fully charged energy weapon, one clean high ping with a soft electric shimmer" `
 --job rail_shot="A railgun firing, a violent sharp electric crack and a deep supersonic boom, metallic twang of magnetic rails, short and powerful" `
 --job rail_cancel="An energy weapon powering down, a falling electric whine dropping in pitch and fading out with a soft crackle" `
 --job station_insert="A heavy metal rifle placed into a steel charging cradle, a solid metallic clunk and a click of a latch locking" `
 --job station_remove="A metal latch releasing and a heavy rifle lifted out of a steel cradle, a click and a short metallic slide" `
 --job station_full="A soft electronic chime of a charger finishing, two gentle rising tones, calm and clean" *> "$out/log_short.txt"
"short: $($sw.Elapsed.TotalSeconds)" | Out-File "$out/timing.txt" -Append
