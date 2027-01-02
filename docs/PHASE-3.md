# Phase 3 Voice

Implemented: push-to-talk recording, transcription via OpenAI, spoken replies with playback, consent, mic permission restricted to app page, transcribing state, late-audio guard via request counter, speak error reporting, unmount mic release.

Unverified: not tested with real mic/key. Manual steps: allow mic, record, verify transcript and spoken reply; test missing key, oversized audio, stop during speak load.
Known problems: voice requires OpenAI key even if chat uses another provider.
