# Mentor Launchpad Setup

## Requirements

- Node.js 24
- VS Code
- The project files, including the `content`, `mentor-launchpad`, and `storage` folders

## Start the app

1. Open the `IPT660` project folder in VS Code.
2. Open a terminal at the project root, where `server.js` is located.
3. If dependencies are not installed, run:

   ```bash
   npm install
   ```

4. Start the server:

   ```bash
   node server.js
   ```

5. Open [http://localhost:3000](http://localhost:3000) in your browser.

## Demo sign-in

Use the following demo account on the sign-in page:

- **Username:** `demo`
- **Password:** `demo123`

These credentials are for this local demo only. Do not reuse them for real accounts.
# Run every project at once (presentation mode)

From the repo root:

```bash
npm install
npm run demo
```

This starts each project's backend and routes them all through port 8000:

| Project | URL |
| --- | --- |
| Project picker | http://localhost:8000 |
| Mentor Launchpad | http://mentor.localhost:8000 |
| Interview Ready (Ean) | http://ean.localhost:8000 |
| GroupFruit (Mary) | http://groupfruit.localhost:8000 |
| Back Pocket | http://backpocket.localhost:8000 |

- Use Chrome, Edge, or Firefox; they resolve `*.localhost` automatically.
- Backends run on ports 3000–3002 behind the router; those ports and 8000 must be free. Set `DEMO_PORT` to move the router.
- Back Pocket loads its content from Supabase, so it needs internet.
- Each project's terminal output is prefixed with its name. Ctrl+C stops everything.
