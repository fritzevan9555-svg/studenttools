# Video Transcript Feature

A new tool that takes an uploaded video or audio file, extracts audio if needed, transcribes it via AI (multi-language, incl. Indonesian), and shows the transcript with copy / download options (.txt and .srt with timestamps).

## User flow
1. User opens **Video Transcript** from Home (new card) or `/video-transcript`.
2. Uploads a video (mp4/mov/webm/mkv) or audio (mp3/wav/m4a/ogg/webm) file, up to ~100 MB.
3. Picks language: **Auto-detect** (default) or explicit choice — English, Indonesian (Bahasa Indonesia), Spanish, French, German, Portuguese, Italian, Dutch, Japanese, Korean, Chinese, Arabic, Hindi, Russian, Turkish, Vietnamese, Thai, Filipino, Malay, and more.
4. If video: extract audio client-side with ffmpeg.wasm (already in project) → mono 16 kHz MP3 to keep upload small.
5. Long files auto-chunked (~10-minute segments) client-side; each chunk sent to the transcription edge function; results stitched with offset timestamps.
6. UI shows progress bar (extract → upload → transcribe per chunk), then the transcript view.
7. Output: plain text preview + copy button + download `.txt` and `.srt`.

## Backend
- New Supabase Edge Function `transcribe-audio`:
  - Accepts `multipart/form-data` with `file`, `language` (optional ISO-639-1 code, empty = auto).
  - Calls Lovable AI Gateway `POST /v1/audio/transcriptions` with `openai/gpt-4o-mini-transcribe`, JSON response format so we get segments/timestamps when available.
  - Returns `{ text, segments?: [{start,end,text}], language }`.
  - Handles 402/429 gracefully and surfaces messages.
  - CORS + zod input validation + 25 MB body guard per request.

## Frontend
- `src/pages/VideoTranscript.tsx` — new page with dropzone, language `<Select>`, progress, transcript panel, copy/download actions, and `PostProcessAdCard` after success.
- `src/lib/audio-extract.ts` — helper that uses existing `getFFmpeg` to extract mono 16 kHz MP3 from video and to split long audio into ~10-minute chunks; returns `Blob[]` + offsets.
- Route wired in `src/App.tsx` at `/video-transcript`.
- Home card added in `src/pages/Home.tsx` (matching existing tool card style).

## Language handling
- Language `<Select>` with a curated list (auto-detect first, Indonesian prominent).
- Sent as ISO-639-1 (`id`, `en`, …) or omitted for auto-detect (per Lovable AI STT rules — locale strings rejected).

## Notes / limits
- All heavy audio extraction runs client-side (privacy + saves credits).
- Transcription uses Lovable AI (no extra keys needed); if credits exhausted, show a clear billing error.
- No changes to existing tools or theming.
