# Interview Ready prototype

A static learning prototype for international college students practicing U.S. job interviews. It includes lessons, sample job-search resources, video-recorded behavioral interview practice with playback, rubric-based self-reflection, a session dashboard, and a session reset.

Project requirements, deliverable links, and completion evidence are documented in `../REQUIREMENTS_AND_DELIVERABLES.md`. The implemented system diagrams are in `../IMPLEMENTED_ARCHITECTURE.md`, and the final reflection is in `../FINAL_REFLECTION.md`.

## Run locally

For accounts and saved recordings, run `npm start` from `../backend` and open `http://localhost:3000`. The backend creates the SQLite database automatically. See `../backend/README.md` for details.

The current preview bundles the JSON source files into `content.js`, so the lessons can open directly from `index.html`. Use a local server for camera and microphone features because browsers restrict recording to HTTPS or localhost. Bootstrap is loaded from jsDelivr, so styling requires an internet connection.

To refresh the bundled content after editing the JSON source files, run PowerShell from this folder:

```powershell
./build-content.ps1
```

For a local HTTP preview, run `python -m http.server 8000` from this folder and open `http://localhost:8000`.

## Publish a public test link with GitHub Pages

1. Merge the prototype and `.github/workflows/deploy-interview-ready.yml` into the repository's `main` branch, or run the workflow manually from the **Actions** tab.
2. In GitHub, open **Settings → Pages** and choose **GitHub Actions** as the build and deployment source.
3. Wait for **Deploy Interview Ready prototype** to finish in the **Actions** tab. Open the published Pages URL shown by the deployment.
4. Test the URL in a private/incognito window. No account or sign-in should be needed to use the static demo.

The workflow publishes the `lms-preview` folder directly and runs on changes to the prototype source or its JSON data on `main`. The repository owner must enable GitHub Pages with the GitHub Actions source before the first deployment.

## Try the prototype

1. Open **Interview Preparation** and mark a lesson complete.
2. Open **Work Authorization & Sponsorship**, select each conversation topic, expand the guidance resources, and review matching job-search resources.
3. Open **Mock Interview**, allow camera and microphone access when prompted, record an answer, stop the recording, play it back, then complete the self-assessment rubric.
4. Complete the reflection and open **Session Dashboard** to inspect progress and session metrics.
5. Select **Reset session** to clear the current page session and start again.

## Data and privacy

Source content lives in `../module.json`, `../mock_interview_activity.json`, `../reflection_activity.json`, `../feedback_rubric.json`, and `../job_search_resources.json`. `build-content.ps1` bundles them into `content.js` for local-file compatibility. The prototype does not request accounts or profiles, use a backend, or save progress, metrics, or recordings. Recordings are held as in-memory browser object URLs for the current page session and are cleared by refresh, closing the page, or using Reset session. Camera and microphone access is requested only after the learner selects **Start recording**. Browsers require HTTPS or localhost for camera access.

Feedback is generated locally from the self-rating rubric and simple text cues. It is not AI grading, a hiring prediction, immigration advice, or an evaluation of eligibility. Resource examples are general suggestions; users should verify current employer requirements and consult appropriate campus staff for individual guidance.

## Known prototype limits

- Resources are examples and do not list live job openings or confirm sponsorship availability.
- The app does not upload recordings or analyze their video or audio; learners use playback and the self-assessment rubric to reflect.
- Bootstrap is loaded from a CDN.
- The app is a prototype, not a production learning management system.
