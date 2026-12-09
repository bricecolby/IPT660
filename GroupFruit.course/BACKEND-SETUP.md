# GroupFruit feedback backend

This local classroom prototype adds a learner feedback form, a private course-owner inbox, and a SQLite database. It uses Node.js built-in modules; there is no `npm install` step.

## Start it in VS Code

1. Open the `IPT660` project in VS Code.
2. Choose **Terminal → New Terminal**.
3. Enter `cd .\GroupFruit.course` and press Enter.
4. Check that Node.js is available by entering `node -v`. This project needs Node.js 22.13 or newer for its built-in SQLite module. If VS Code says `node` is not recognized after installing Node.js, close the terminal, open a new one, and try again; restart VS Code if needed.
5. Start the backend with `node server.mjs`.
6. Keep that terminal open while using the prototype.
7. Open `http://127.0.0.1:3000/` in your browser. Use this address instead of Live Server; the backend serves the course and handles its form submissions.

## First use

1. Open `http://127.0.0.1:3000/admin`.
2. On first use, create your separate course-owner account. Use an email and a password of at least 12 characters. The password is stored as a salted hash, not as readable text.
3. Open the course, choose **Share feedback**, submit a test item, and return to the private inbox.
4. Filter submissions by feedback type, course area, or status. Each item begins as **New**; you can change it to **Read but not yet addressed** or **Completed**.

## Inspect the database

The first server start creates `data/groupfruit-feedback.sqlite`. Open that file in SQLite Viewer from VS Code Explorer to inspect the tables and submissions. The `feedback_submissions` table stores feedback. The `admin_account` table stores the one course-owner login record. The local `.gitignore` keeps the database, email secrets, and learner submissions out of GitHub.

## Email alerts

The backend saves feedback even when email is not configured. To turn on notification emails, copy `.env.example` to `.env`, then enter a Resend API key. By default, alerts go to the email used for your owner account; `NOTIFICATION_EMAIL` can override that. The sender address may need verification depending on your Resend account. Restart `node server.mjs` after changing `.env`.

Email alerts include the submission number, feedback type, and course area. They do not include the learner's message or contact email. Do not commit `.env` or share its API key.

## Scope and limits

This is for a local classroom demonstration. The server binds only to this computer (`127.0.0.1`), and sign-in sessions are held in memory. It is not configured for internet hosting. A public deployment would need a production host, HTTPS, durable session storage, and reviewed security settings.
