# KineticForge Neural Voice Coach Pipeline (`en-US-BrianNeural`)

KineticForge uses **Microsoft Brian Neural (`en-US-BrianNeural`)** pre-rendered at development time via Edge TTS (`edge-tts`) and bundled as compact static MP3 assets under `public/audio/voice/brian/`. Normal app playback and all builds (`npm run build`) run **100% offline** with zero cloud speech dependencies.

## Delivery Profiles

| Profile | Rate | Pitch | Volume | Usage |
|---|---|---|---|---|
| `standard` | `+0%` | `+0Hz` | `+0%` | Workout guidance, rest alerts, test phrase |
| `exercise_demo` | `-8%` | `+0Hz` | `+0%` | Spoken instructions from `src/data/exercises.ts` |
| `countdown` | `+5%` | `+0Hz` | `+0%` | Countdown ticks (`1..10`), reps (`1..100`), remaining cues |
| `form_correction` | `+0%` | `+0Hz` | `+0%` | Validated Pose AI form corrections & framing cues |
| `motivation` | `+5%` | `+5Hz` | `+0%` | Concise encouragement & PR announcements |
| `recovery` | `-10%` | `+0Hz` | `+0%` | Safety, breathing, hydration, recovery cues |

## Incremental Regeneration Workflow (Windows)

1. Edit scripts or exercise instructions in `src/data/exercises.ts` or `scripts/build-voice-inventory.mjs`.
2. Rebuild the structured inventory (`scripts/voice-inventory.json`):
   ```powershell
   npm run voice:inventory
   ```
3. Generate **only missing or hash-changed clips** using the installed Python 3.12 Edge TTS venv:
   ```powershell
   npm run voice:generate
   ```
   Or invoke Python explicitly:
   ```powershell
   & "$env:USERPROFILE\Downloads\LQA-Voice-Test\.venv\Scripts\python.exe" scripts/generate-voice-coach.py
   ```
4. To force-regenerate every MP3 clip cleanly:
   ```powershell
   & "$env:USERPROFILE\Downloads\LQA-Voice-Test\.venv\Scripts\python.exe" scripts/generate-voice-coach.py --force
   ```

## Validation & Safety

- Each clip is written to `.mp3.tmp`, checked for non-empty length (`>= 512` bytes) and valid MP3 header (`ID3` or MPEG sync `0xFF`), and atomically swapped via `os.replace()`.
- `npm run verify:assets` (also part of `npm run build`) verifies that `public/audio/voice/brian/manifest.json` and every referenced MP3 clip exist on disk without ever running Edge TTS during CI or production builds.
