# Interview Ready — Implemented Architecture

These diagrams describe the implemented prototype on the `ean_working` branch. The public GitHub Pages site provides guest practice. The local Node application adds accounts and SQLite persistence for profiles, ratings, and recordings.

## System context

```mermaid
flowchart LR
  student["International college student"]
  module["Interview Ready learning module<br/>Lessons, video practice, playback,<br/>self-assessment, and reflection"]
  pages["GitHub Pages<br/>Public guest prototype"]
  local["Local Node host<br/>Account-enabled prototype"]
  support["Campus career services and<br/>international student office"]

  student -->|Uses in a browser| module
  pages -->|Serves guest version| module
  local -->|Serves account-enabled version| module
  student -.->|Seeks individual guidance| support
```

## Container diagram

```mermaid
flowchart LR
  student["Student browser"]

  subgraph system["Interview Ready"]
    web["Web interface<br/>HTML, Bootstrap, CSS, JavaScript"]
    content["Learning content<br/>JSON bundled into content.js"]
    api["Backend API<br/>Node.js HTTP server"]
    db[("SQLite database<br/>Profiles, sessions, ratings, videos")]
  end

  student -->|HTTPS on GitHub Pages or<br/>HTTP on localhost| web
  web -->|Loads lessons and rubric| content
  web -->|Account, profile, rating,<br/>and video requests| api
  api -->|Parameterized SQL| db
```

The static GitHub Pages deployment serves the web interface and content. The account-enabled local deployment serves every component from `http://localhost:3000`.

## Component diagram

```mermaid
flowchart TB
  ui["Navigation and lesson renderer"]
  recorder["Video recorder and playback<br/>MediaRecorder API"]
  assessment["Five-point self-assessment<br/>Per-question and 35-point overall score"]
  account["Account and profile interface"]
  tracker["Session progress and metrics"]
  api["HTTP route handler"]
  auth["Session authentication<br/>HttpOnly cookie and scrypt password hash"]
  repository["SQLite queries"]
  db[("interview-ready.sqlite")]

  ui --> recorder
  ui --> assessment
  ui --> tracker
  account --> api
  assessment -->|Save ratings when signed in| api
  recorder -->|Save completed video when signed in| api
  api --> auth
  api --> repository
  repository --> db
```

## Profile and recording flow

```mermaid
sequenceDiagram
  actor Student
  participant Browser
  participant API as Node API
  participant DB as SQLite

  Student->>Browser: Create account or sign in
  Browser->>API: Submit profile credentials
  API->>DB: Save or load profile and session
  DB-->>API: Account data
  API-->>Browser: HttpOnly session cookie
  Student->>Browser: Record and stop an answer
  Browser->>Browser: Create immediate playback URL
  Browser->>API: Upload completed recording
  API->>DB: Save video for account and question
  Student->>Browser: Complete self-assessment
  Browser->>API: Save rubric ratings
  API->>DB: Upsert ratings
```

## Scope decisions

- General educational content does not provide individualized immigration advice.
- The prototype does not analyze video or audio with AI. Feedback comes from the learner’s five-point self-assessment.
- Video editing, transcription, sharing, maps, and live government updates remain outside the prototype.
- Permanent account video storage is included by explicit project direction, even though it appeared in an earlier out-of-scope draft.
