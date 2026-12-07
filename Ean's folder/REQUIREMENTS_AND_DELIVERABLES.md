# Interview Ready Requirements and Deliverables

## Requirements traceability matrix

| ID | Requirement | Implementation | Verification / evidence | Status |
| --- | --- | --- | --- | --- |
| R1 | Extend the existing front-end prototype with a backend | `backend/server.js` serves the prototype and API from `http://localhost:3000` | Start with `npm start`; `/api/health` returns ready | Complete |
| R2 | Save student profiles | SQLite `users` table plus register, login, profile, and session routes | A profile can be created, edited, signed out, and loaded after sign-in | Complete |
| R3 | Record a short interview answer | Mock Interview uses the browser MediaRecorder API with camera and microphone | Start and stop controls were exercised with a hardware camera and microphone | Complete |
| R4 | Play the completed recording | Each stopped recording becomes a video element with playback controls and sound | Playback was verified with video dimensions, elapsed playback, and a nonzero audio signal | Complete |
| R5 | Record another attempt | **Record again** replaces the current question’s recording and increments the retake metric | Two sequential recordings and playback were verified | Complete |
| R6 | Support self-critique and feedback | Seven criteria use ratings from 1 to 5; feedback changes with the ratings | Seven ratings of 5 produce 35/35; changing a rating updates the score and suggestions | Complete |
| R7 | Provide an overall benchmark | The five question scores are averaged to a final score out of 35; 28/35 is satisfactory | 28/35 shows Satisfactory and 27.8/35 recommends redoing the mock interview | Complete |
| R8 | Connect profile, assessment, and recording data to the backend | Signed-in profiles, ratings, and videos use authenticated API routes and SQLite | Saved ratings reload after refresh; video data is isolated by account | Complete |
| R9 | Provide a working version and setup instructions | Public guest site and local backend instructions are documented | Links and commands are listed below | Complete |
| R10 | Keep the repository current | Implementation is committed to `ean_working` | Repository link is listed below | Complete |
| R11 | Provide updated requirements and diagrams | This matrix and the implemented architecture diagrams document the current design | Markdown files open directly in the repository | Complete |
| R12 | Provide a final reflection and self-rating | `FINAL_REFLECTION.md` documents learning, limitations, and next steps | File is listed below | Complete |

## Deliverables

- Public guest prototype: <https://sobe-96.github.io/interview-ready-practice/#mock-interview>
- Account-enabled version: run locally from `backend` with `npm start`, then open <http://localhost:3000>
- Repository branch: <https://github.com/bricecolby/IPT660/tree/ean_working>
- Requirements matrix: this file
- Architecture diagrams: `IMPLEMENTED_ARCHITECTURE.md`
- Final reflection: `FINAL_REFLECTION.md`

## Scope

Included in the prototype are lessons, job interview practice, work authorization conversation guidance, video recording and playback, student self-assessment, a 35-point benchmark, profiles, ratings, and account video storage.

The prototype excludes individualized legal or immigration advice, live government feeds, maps, video editing, transcription, sharing recordings with other users, automated video analysis, and a production administration interface.

Permanent video storage is included because it was explicitly requested after the earlier scope draft was written.

## Completion checklist

- [x] Public guest link
- [x] Account-enabled local setup
- [x] Repository branch
- [x] Requirements matrix
- [x] Updated architecture diagrams
- [x] Final reflection and self-rating
- [x] Camera, microphone, playback, retake, scoring, account, and persistence checks
