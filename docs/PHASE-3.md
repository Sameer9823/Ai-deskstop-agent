# Phase 3 Voice

Implemented: push-to-talk recording via getUserMedia/MediaRecorder (webm), 60s limit, consent prompt, transcription via OpenAI, spoken replies via generateSpeech with playback in renderer. Mic button in chat. Stop button/new recording/chat switch stop playback. CSP media-src self blob. Mic permission granted only for app page. Missing OpenAI key shows error.

Unverified: real microphone and OpenAI key not tested in this environment. Manual steps: allow mic, hold/click Mic, speak, verify transcript and spoken reply; test missing key error, oversized audio, cancel.
Known problems: none.
