# StudentTools

[Open StudentTools](https://studenttools.lovable.app/) · [Browse the 14 tools](https://studenttools.lovable.app/#tools) · [Run locally](#run-locally) · [Check what leaves the browser](#what-leaves-the-browser)

Turn typed notes into a handwritten page, assemble a PDF, compress a video or transcribe a recording. StudentTools is a React and TypeScript app. Many tools process files in the browser. Others send selected content to a service, so check the [data flow](#what-leaves-the-browser) before using private material.

[![HandTextAI turns typed lab notes about light and shadow into handwriting on ruled paper. The controls show font, size, spacing and ink color.](studenttools-handtext.jpg)](https://studenttools.lovable.app/handtext)

**Try it in [HandTextAI](https://studenttools.lovable.app/handtext).** Type a short paragraph, choose **Caveat** and **Ruled lines**, then compare **Before** with **After**. Save the page as a PNG or PDF. Use the same random seed, text and settings to reproduce the layout.

## Choose a tool

| Task | Where to start |
| --- | --- |
| Prepare a handout | [PDF Toolkit](https://studenttools.lovable.app/pdf-toolkit) merges, splits, compresses, rotates, reorders and extracts pages. It also converts images to PDF and fits multiple pages on one sheet. |
| Clean up a photo | [Metadata Cleaner](https://studenttools.lovable.app/image-cleaner) strips metadata from JPEG, PNG and WebP files up to 25 MiB. [Background Remover](https://studenttools.lovable.app/background-remover) makes a transparent PNG. [Image Upscaler](https://studenttools.lovable.app/image-upscaler) enlarges images locally. |
| Meet an upload limit | [Media Compressor](https://studenttools.lovable.app/media-compressor) reduces image or video size. [File Converter](https://studenttools.lovable.app/file-converter) changes document, image, audio and video formats. |
| Edit a recording | [Video Editor](https://studenttools.lovable.app/video-editor) trims, combines and crops clips. [Video Transcript](https://studenttools.lovable.app/video-transcript) extracts audio and requests a transcript. |
| Work with text | [Paraphraser & Humanizer](https://studenttools.lovable.app/tools/paraphraser-humanizer) offers several rewrite modes. [Similarity Checker](https://studenttools.lovable.app/similarity-checker) compares sentences with web sources. [Writing Error Adder](https://studenttools.lovable.app/writing-error-adder) inserts spelling or punctuation errors. |
| Prepare slides | [PPT Generator](https://studenttools.lovable.app/ppt-generator) turns a topic into a deck with optional images and exports PPTX or PDF. |
| Recover a damaged file | [Data Recovery](https://studenttools.lovable.app/data-recovery) attempts to extract usable content from documents, spreadsheets and images. Work on a copy and review the recovered content. |

[![PDF Toolkit showing the Merge PDFs, Split PDF and Compress PDF actions.](studenttools-pdf-toolkit.jpg)](https://studenttools.lovable.app/pdf-toolkit)

**Example workflow.** Use [Image to PDF](https://studenttools.lovable.app/pdf-toolkit/image-to-pdf) to assemble photographed pages, [Reorder / Remove](https://studenttools.lovable.app/pdf-toolkit/reorder) to fix the sequence, then [Compress PDF](https://studenttools.lovable.app/pdf-toolkit/compress) to reduce the file size. Download the result of each step and use it as the input for the next.

## Run locally

Use Node.js and npm from the repository root. The following setup was tested with Node.js 26.13.1 and npm 11.20.0. It leaves both package files unchanged.

```sh
npm install --no-save --no-package-lock --legacy-peer-deps --ignore-scripts --no-audit --no-fund onnxruntime-web@1.21.0
```

The current npm lockfile is missing dependencies, and the upscaler’s TensorFlow peer range conflicts with the version in `package.json`. This workaround resolves the manifest without the lockfile and supplies the ONNX runtime required by background removal. Versions can vary between installs.

The [Supabase client](src/integrations/supabase/client.ts) initializes when the app loads. For a **browser-only preview** on macOS or Linux, start Vite with temporary local settings. The example uses a placeholder key and does not provide a working backend.

```sh
VITE_SUPABASE_URL=http://127.0.0.1:54321 VITE_SUPABASE_PUBLISHABLE_KEY=local-ui-placeholder npm run dev -- --host 127.0.0.1
```

Open the URL Vite prints, normally `http://127.0.0.1:8080`. Visit `/handtext` or `/pdf-toolkit` to check the interface. For a text-only check, open `/tools/paraphraser-humanizer`, choose **Humanize**, enter “We delve into a comprehensive tapestry.” and click **Humanize Text**. The expected result is “We explore a broad range.”

### Connect the hosted features

Set the following browser values in an untracked `.env.local` file for your Supabase project. Run `npm run dev` without the temporary overrides above. Restart Vite after changing environment values.

```dotenv
VITE_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=YOUR_PUBLISHABLE_KEY
```

Deploy the required [Edge Functions](supabase/functions/) to that project and configure provider secrets on the server. Keep service-role and provider keys out of `VITE_*` variables, which are included in the browser build.

## What leaves the browser

PDF operations, handwriting, metadata cleaning and the **Humanize** mode work locally. Humanize applies the [shared English phrase rules](supabase/functions/rewrite-text/turnitout.ts) and can leave unmatched text unchanged. Some local tools still download fonts, models or WebAssembly files.

| Feature and source | Content sent when used | Server configuration |
| --- | --- | --- |
| [Other rewrite modes](supabase/functions/rewrite-text/index.ts) | Input text and rewrite preferences | `GROQ_API_KEY` or `LOVABLE_API_KEY` |
| [Similarity search](supabase/functions/similarity-check/index.ts) | Submitted text for sentence searches, up to 25 sentences checked | `FIRECRAWL_API_KEY` |
| [AI detection](supabase/functions/ai-detect/index.ts) | Text for analysis | `LOVABLE_API_KEY` |
| [Transcription](supabase/functions/transcribe-audio/index.ts) | Audio chunks extracted in the browser | `LOVABLE_API_KEY` |
| [Presentation generation](supabase/functions/generate-presentation/index.ts) | Topic, extra instructions and deck settings | `GEMINI_API_KEY` or `GROQ_API_KEY` |
| [Optional deep repair](supabase/functions/recover-file/index.ts) | File type and up to 40,000 characters of recovered text | `GROQ_API_KEY` or `LOVABLE_API_KEY` |

Slide images are a separate request. With images enabled, the [image loader](src/lib/slide-images.ts) sends image prompts to Pollinations. Switch images off to generate a text-only deck. Review search matches and generated content before relying on them.

## Develop and deploy

| Command | Purpose |
| --- | --- |
| `npm test` / `npm run test:watch` | Run [Vitest checks](src/test/) once or during edits. |
| `npm run lint` | Check the source with ESLint. |
| `npm run build` / `npm run build:dev` | Produce the production or development build in `dist/`. |
| `npm run preview` | Serve the built app locally. Set browser environment values **before** building. |

- **Routes.** [App.tsx](src/App.tsx) maps URLs to [pages](src/pages/). [Home.tsx](src/pages/Home.tsx) supplies the search catalog. Add new tools in both places. Configure the production host to serve `index.html` for direct visits to app routes.
- **Media.** [Vite](vite.config.ts) sets `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: credentialless`. Match these headers in production for multithreaded FFmpeg. The [loader](src/lib/ffmpeg-loader.ts) also tries a single-threaded build.
- **Assets.** The home logo uses a [Lovable asset reference](src/assets/student-tools-logo.png.asset.json). If the logo is missing on another host, check whether it serves the referenced asset path.
- **Old caches.** Keep [sw.js](public/sw.js) available at `/sw.js`. It clears previous caches and unregisters itself on activation.
