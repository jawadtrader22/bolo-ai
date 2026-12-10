# Bolo AI 🗣️

**Free, open-source AI English speaking tutor for Android — with a talking 3D face.**

Have real voice calls with Aria, a 3D tutor who lip-syncs, blinks, listens when you interrupt and corrects your English as you speak. Bring your own Gemini, OpenAI or Grok key. No login, no server, no subscription.

**[⬇ Download the APK](https://github.com/jawadtrader22/bolo-ai/releases/latest/download/BoloAI.apk)** · **[Website](https://jawadtrader22.github.io/bolo-ai/)**

<p>
  <img src="docs/img/call.jpg" width="230" alt="Voice call with the 3D tutor" />
  <img src="docs/img/home.jpg" width="230" alt="Progress and lesson notes" />
  <img src="docs/img/style.jpg" width="230" alt="Tutor style settings" />
</p>

## Features

- **Aria greets you** — a different hello each time you open the app (morning, evening, "missed you"…) and she talks you through setup, asking each question in her own words and reacting to your answers (your language, level, goals…); these lines are pre-recorded, so they cost nothing
- **Talking 3D tutor** — real-time lip-sync, natural blinking, eye contact and idle motion
- **Voice calls with barge-in** — interrupt any time; mic mute; idle calls auto-end
- **Corrections your way** — gentle, every mistake, or a list at the end
- **Memory** — each lesson is summarised (mistakes, new words, level) and revisited next time; now and then Aria offers to continue your last conversation
- **Guided course** — 30 short lessons from A1 to C1, picked in order automatically (or choose free talk / a role-play). When a lesson ends, Aria asks: next lesson, more practice, or a repeat — and moves on in the same call
- **IELTS speaking mock test** — full Part 1-2-3 test with an estimated band score
- **Lesson report card** — after every lesson: fluency, grammar and vocabulary scores, one tip, your mistakes and new words with meanings in your language
- **Daily practice** — 3-minute spaced-review cards for your new words, plus "Say it right" for your own corrected sentences with a word-by-word pronunciation score (Gemini key)
- **Daily reminder** — one gentle notification at your time, skipped on days you already practised
- **Type instead of talk** — ⌨️ during a call, for noisy or quiet places
- **Achievement cards** — after a lesson or from Progress, the app draws an image of your real score (XP, IELTS band, streak, badges) and shares it with the download link; the numbers come from your saved lessons, so they cannot be edited
- **14 role-plays** — job interview, café, doctor, airport, visa interview, small talk…
- **Teaching mode** (switch on the home screen) — Auto, Teacher (explains in your language, you practise in English), Hints, or English only; Auto uses less of your language as your level grows
- **Smart subtitles** — sentences to repeat glow green, words to learn glow amber, and what you say in Urdu (or Hindi, Arabic…) is written in your own script; they follow the conversation, and scrolling up to re-read shows a "Latest" button
- **Lesson length** — Short (~5 min), Medium (~12 min, default) or Long (~20 min); each course lesson teaches phrases one by one, practises them in role-plays and free talk, checks them, then recaps
- **Tutor style** — speed, accent (US/UK/AU/IN), reply length, mood, subtitles
- **Choose your tutor's avatar** — realistic 3D, a light CC0 3D one, a painted 2D Aria (lightest: about 170 KB, picked automatically on phones with 4 GB RAM or less), or upload your own `.glb` (e.g. made from a selfie at [avaturn.me](https://avaturn.me)); it stays on the phone
- **Goals, focus and interests** — pick several of each (job interview + travel, pronunciation + vocabulary, cricket + movies…); the tutor steers lessons to match
- **Progress & rewards** — XP, levels and ranks, streaks, a weekly chart and 15 badges, all scored automatically from your lessons
- **One key per provider** — save Gemini, OpenAI and Grok keys side by side and switch any time
- **Automatic update check** — when a new version is out, a popup offers Download or Ignore (also ⋮ menu → Updates & about); downloads straight from GitHub Releases
- **Easy key setup** — no key yet, or a key that stopped working? A popup walks you through getting a free Gemini key
- **Profiles** — one per learner, CEFR "Test me" placement, kid-safe mode under 13, streaks
- **Screen stays on during lessons** — like a video call, it won't dim mid-conversation
- **Media volume** — the phone's volume buttons control Aria's voice as media, not call volume
- **Live cost meter** — this call's cost and your all-time total, each can be turned on or off
- **Backup & restore** — learners and lessons as one text backup (API keys never included)
- **Offline-first data** — everything except the call itself works without internet

## Upgrading from v1.0.5 or older

From v1.0.6 the app id is `io.github.jawadtrader22.boloai` (was `com.boloai.app`, a name other apps also use), registered for Android developer verification. It installs as a new app, so move your data once: in the old app open **⋮ → Backup & restore → Copy backup**, install the new APK, tap **Have a backup? Restore** on its first screen and paste it, then uninstall the old app. API keys are not in the backup; paste them again.

## Providers

| Provider | Default model | ≈ cost / 10 min | Get a key |
|---|---|---|---|
| Gemini Live (default) | `gemini-4-live` | ~$0.10 | [aistudio.google.com/apikey](https://aistudio.google.com/apikey) |
| OpenAI Realtime | `gpt-realtime-2.1-mini` | ~$0.25 | [platform.openai.com/api-keys](https://platform.openai.com/api-keys) |
| Grok Voice (xAI) | `grok-voice-latest` | ~$0.50 | [console.x.ai](https://console.x.ai) |

Costs are estimates from test calls (Dec 2026). The key is stored only in the app's local storage on your phone and is sent only to the provider you choose.

## Build from source

```bash
npm install
npm run dev            # web version at http://localhost:5173 (add ?test for scripted test clips)
npm run build
npx cap sync android
cd android-app && ./gradlew assembleDebug
```

Avatars: `tools/avatar/` rebuilds the light avatar in Blender 5.3 + [MPFB](https://static.makehumancommunity.org/mpfb.html) (headless, see the script headers): `blender --background --python build_avatar.py -- aria.json`, then `npx @gltf-transform/cli optimize out/aria.glb ../../public/avatars/simple.glb --compress meshopt --texture-compress webp --texture-size 2048`. Your own avatar needs a Mixamo-style skeleton plus ARKit and Oculus viseme blend shapes ([TalkingHead avatar requirements](https://github.com/met4citizen/TalkingHead#appendix-a-create-your-own-3d-avatar)).

For development you can prefill keys in `.env.development.local` (see `.env.development.local.example`). Dev keys are never included in production builds.

Release signing reads `android-app/keystore.properties` (gitignored):

```properties
storeFile=bolo-release.jks
storePassword=...
keyAlias=bolo
keyPassword=...
```

## Stack

Vite + React + TypeScript + Tailwind → Capacitor (Android). Avatar: [TalkingHead](https://github.com/met4citizen/TalkingHead) + [HeadAudio](https://github.com/met4citizen/HeadAudio) (three.js). Voice: Gemini Live API, OpenAI Realtime API, xAI Voice Agent API over WebSockets.

## Privacy

There is no Bolo AI server. Profiles, lessons and keys live in your phone's storage. During a call, microphone audio goes directly to the AI provider you selected, under that provider's terms.

## License

Code: [MIT](LICENSE).

Third-party assets keep their own licenses:
- `public/avatars/avaturn.glb` — sample avatar from the TalkingHead project, made with Avaturn; **free for non-commercial use only**. Replace it before any commercial use.
- `public/aria2d/` — painted 2D Aria, generated with OpenAI gpt-image for this project (portrait plus mouth and blink edits); animated in `src/puppet.ts`.
- `public/avatars/simple.glb` — built with MPFB from MakeHuman assets, TalkingHead's MPFB rig and Mika Suominen's viseme/face-unit packs, all CC0.
- `public/env/wooden_lounge.hdr` and `room-bg.jpg` — [Poly Haven](https://polyhaven.com/a/wooden_lounge), CC0.
- TalkingHead and HeadAudio — MIT.
