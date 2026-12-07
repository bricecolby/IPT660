# Final Reflection and Self-Rating

## What I built

I extended my Interview Ready front-end prototype with a Node.js backend and a SQLite database. The module helps international college students review interview guidance, record answers to five mock interview questions, play their videos back with sound, and assess their performance with a five-point rubric. The application calculates a final score out of 35 and recommends whether the learner is satisfactory or should redo the mock interview.

The backend adds student accounts and profiles. Signed-in learners can save their ratings and completed videos. The public GitHub Pages version remains available for guest testing, and the account-enabled version can be run locally with the documented setup steps.

## What I learned

I learned how the browser front end, API routes, and database work together. I used the browser MediaRecorder API to request camera and microphone access, collect a recording, stop it, and create a playback file. I also learned how to design SQLite tables for users, sessions, ratings, and videos, and how to keep one student’s information separate from another student’s information.

The scoring feature helped me practice translating a rubric into JavaScript logic. Each question is scored out of 35, and the five question scores are averaged so the final benchmark also remains out of 35.

## Troubleshooting and testing

I checked the recording workflow with a real camera and microphone. I confirmed that the first take and a second take both produced video and audio playback. I tested the self-assessment by choosing 5 for all seven criteria and receiving 35/35, then changing a rating and confirming that the score and feedback changed. I also tested the final benchmark at 28/35 and below 28/35.

For the backend, I created accounts, saved a rating, refreshed the page, and confirmed that the saved rating returned. I also confirmed that a video saved by one test account was not listed for a different account. Test accounts were removed after verification.

## Limitations and future improvements

The backend version currently runs locally. A future version would deploy the Node server and SQLite storage to a host with HTTPS and persistent storage so other users could create accounts online. I would also add account recovery, storage limits, database backups, automated API checks, and a way for learners to delete their saved recordings.

The feedback is based on learner self-assessment. A future study could determine whether students want optional instructor feedback, while preserving student privacy and keeping immigration guidance within appropriate professional boundaries.

## Self-rating

I rate this project **4 out of 5**. The core requirements work together in one prototype: profiles, recording, playback, retakes, feedback, scoring, persistence, documentation, and public guest access. I would raise the rating after deploying the backend to a production host and adding account recovery and data-deletion controls.
