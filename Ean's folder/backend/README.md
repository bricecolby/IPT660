# Interview Ready backend

This local Node server adds accounts and a SQLite database to the Interview Ready prototype. It serves the same website at `http://localhost:3000` and saves each signed-in student's profile, rubric ratings, and interview videos.

## Start

Use Node.js 24 or newer. From this folder, run:

```powershell
npm start
```

Open `http://localhost:3000`, select **Account**, and create an account. The server creates `data/interview-ready.sqlite` from `schema.sql` when it starts. The `data` folder is excluded from Git so student accounts and recordings are not committed.

Guest practice works without an account. Signed-in ratings are saved when changed, and videos are saved when recording stops. Signing back in restores saved ratings and recordings. Reflection text and session interaction metrics continue to stay in the browser session.

## Data and API

| Data | Storage |
| --- | --- |
| Account name and email | `users` table |
| Password | Salted scrypt hash in `users` |
| Login | HttpOnly session cookie, with its hash in `sessions` |
| Rubric ratings | `ratings` table, per account and question |
| Video | `videos` table, per account and question, up to 25 MB each |

The server provides account, profile, rating, video, and saved-state routes under `/api/`. Authenticated routes use the login cookie and scope queries to the signed-in account. The server binds to `127.0.0.1` for local development.

The public GitHub Pages prototype remains a static guest demo. GitHub Pages cannot run this Node server or SQLite database. Publishing account storage for other people requires a backend host with HTTPS and a persistent storage volume.
