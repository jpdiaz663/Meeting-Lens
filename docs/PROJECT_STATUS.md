# Project Status

Current Phase: 7
Current Task: 7.5
Phase Status: PASS_1

Phases 4, 5, and 6 are ON HOLD. They were not implemented. This Phase 7 pass covers capture and transcription only. Run Phase 7 again after those phases exist. See `docs/phase-7-stabilization.md`.

## Phase 0

- [x] 0.1 Environment inspection
- [x] 0.2 Technical decisions
- [x] 0.3 Functional requirements

## Phase 1

- [x] 1.1 Monorepo
- [x] 1.2 Frontend
- [x] 1.3 Backend
- [x] 1.4 Shared packages
- [x] 1.5 Testing

## Phase 2

- [x] 2.1 Capture research
- [x] 2.2 Capture implementation
- [x] 2.3 Audio chunks

## Phase 3

- [x] 3.1 Transcription contract
- [x] 3.2 Selected provider
- [x] 3.3 Capture integration
- [x] 3.4 Transcription panel

## Phase 4 — ON HOLD

Not implemented. Do not treat these tasks as done.

- [ ] 4.1 Translation service
- [ ] 4.2 Translation implementation
- [ ] 4.3 Translation interface

## Phase 5 — ON HOLD

Not implemented. Do not treat these tasks as done.

- [ ] 5.1 Session context design
- [ ] 5.2 Context management
- [ ] 5.3 AI context model

## Phase 6 — ON HOLD

Not implemented. Do not treat these tasks as done.

- [ ] 6.1 Question detection
- [ ] 6.2 Answer generation
- [ ] 6.3 Answer translation
- [ ] 6.4 Suggestions interface

## Phase 7 — pass 1

Checked items cover capture and transcription only. Repeat the whole phase after Phases 4, 5, and 6.

- [x] 7.1 End-to-end flow
- [x] 7.2 Error handling
- [x] 7.3 Performance
- [x] 7.4 Security and privacy
- [x] 7.5 Documentation

## Approved Phases

- Phase 0. Decision document approved on 2026-12-02.
- Phase 1. Approved when Phase 2 was authorized.
- Phase 2. Approved when Phase 3 was authorized.
- Phase 3 was already implemented when Phases 4, 5, and 6 were put on hold.
- Phases 4, 5, and 6 are on hold. They are not authorized and were not implemented.
- Phase 7 pass 1 is recorded. It must be run again after those phases are implemented.

## Blockers

None

## Decisions

- Hybrid architecture: Cactus Whistle transcribes in the browser. A single cloud text model, behind a server-side interface, handles translation, context, and suggestions in later phases. See `docs/phase-0-decisions.md`.
- Audio is not uploaded and is not stored. Final transcript text leaves the machine only when a cloud text call is made.
- OpenAI is the approved cloud text provider. The exact model id is chosen in Phase 4 from current official documentation.
- WebSockets are out of the MVP. Text operations use HTTP. Fastify remains for the health check and those calls.
- GPT-Live-Transcribe is a documented fallback only. It is not implemented unless Phase 3 shows that Whistle cannot transcribe real mixed meeting audio.
- The monorepo will live at the repository root. pnpm will be enabled with Corepack during Phase 1. Node.js stays at v20.19.4 unless a later phase proves that the frontend build requires Node.js 22.
- The user enters the name and role used to address them before capture starts.
- `DESIGN.md` functional sections govern product behavior. Its marketing-page layout is not copied into the meeting workspace. No UI library.
- pnpm is pinned to 10.26.0. Corepack 0.32 could not activate pnpm 12.25.1.
- TypeScript is 5.9.3. TypeScript 7.0.2 is published, but typescript-eslint 8.74.0 only accepts TypeScript below 6.1.
- jsdom is 27.4.0. jsdom 31 pulls undici 8, which needs Node.js zstd constants that Node.js 20.19 does not provide.
- Server `@types/node` stays on 20.19.43 to match the runtime. Vitest 5.1.2 warns that it prefers `@types/node` 22 or 24. That warning is accepted.
- esbuild is the only dependency allowed to run an install script, because Vite needs its binary.
- Audio capture uses `getDisplayMedia` only. See `docs/phase-2-capture.md`. Chunks are 16 kHz mono PCM and are not stored.
- Live transcription uses Cactus Whistle in the browser. See `docs/phase-3-transcription.md`. Audio is not uploaded. A real meeting recording has not been transcribed yet.
- Phases 4, 5, and 6 stay unimplemented until they leave hold. Phase 7 pass 1 does not accept them. See `docs/phase-7-stabilization.md`.
