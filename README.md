# CampusConnect — College Club Event Management Website

[![Automated checks](https://github.com/rishabh7565/CampusConnect/actions/workflows/registration.yml/badge.svg?branch=main)](https://github.com/rishabh7565/CampusConnect/actions/workflows/registration.yml) · [Contribute](CONTRIBUTING.md) · [Try the sample-only registration demo](https://rishabh7565.github.io/campus/)

A complete recruitment-task project built with Node.js, Express, HTML, CSS and vanilla JavaScript. Data is persisted in `data/runtime.json`, so no database setup is required.

## Registration walkthrough

[<img src="docs/demo/preview.jpg" width="600" alt="Find Design Jam and register a sample student">](https://raw.githubusercontent.com/rishabh7565/CampusConnect/main/docs/demo/walkthrough.mp4)

**[▶ Watch the 13-second demo](https://raw.githubusercontent.com/rishabh7565/CampusConnect/main/docs/demo/walkthrough.mp4)** · [Changelog](CHANGELOG.md)

Find Design Jam and register a sample student. The recording uses sample data.

## Features
- Responsive student-facing Home and Events pages
- Club introduction and featured event
- Search events by name
- Filter events by category
- Event registration form
- Duplicate-registration protection by email per event
- Admin login
- Add, edit and delete events
- Featured event management
- View, search and filter registered students
- Responsive mobile layout

## Run locally
1. Install Node.js (LTS).
2. Open this folder in VS Code.
3. Open the terminal and run:
   ```bash
   npm install
   npm start
   ```
4. Open `http://localhost:3000`.

If port 3000 is in use, choose a different local port before starting the server:

```powershell
$env:PORT = "3001"
npm start
```

Then visit `http://localhost:3001`. On macOS or Linux, use `PORT=3001 npm start`.

To check that the local API is responding, open `/api/events` at the same address. It should return a JSON array of events; this endpoint does not require admin sign-in.

## Admin setup

Set CAMPUS_ADMIN_PASSWORD before starting the server. Use a unique random value of at least 16 characters. Shorter passwords disable login. Refreshing the page signs you out of the interface.
The default username is admin. In PowerShell 7, use the following to avoid putting
a password literal in shell history.

```powershell
$env:CAMPUS_ADMIN_PASSWORD = Read-Host "Local admin password" -MaskInput
npm start
```

For Bash or Zsh on macOS or Linux:

```bash
read -rs -p 'Local admin password: ' CAMPUS_ADMIN_PASSWORD
printf '\n'
export CAMPUS_ADMIN_PASSWORD
npm start
```

For Zsh, use `read -rs 'CAMPUS_ADMIN_PASSWORD?Local admin password: '` instead of Bash's `-p` form. Close the shell when done. Without a password the public pages still work,
but admin sign-in returns HTTP 503.

Use the demo only on a trusted local machine with synthetic registrations.
Keep passwords and registration data out of source control. Configure
`CAMPUS_ADMIN_USER` and `CAMPUS_ADMIN_PASSWORD` through the environment.
Restarting clears all sessions.
Sign out revokes the current session when online. Tokens otherwise expire after eight hours.

## Storage and recovery

On first start the server copies data/db.json into the ignored data/runtime.json. Keep the tracked seed free of real student data. If upgrading an existing installation, preserve your live data outside the repository and point CAMPUS_DB to it. To work on a copy, set CAMPUS_DB to
an existing JSON file with arrays named events and registrations. Stop the
server before copying or restoring the file. Writes use a temporary sibling
then rename, so the folder must be writable. Run a single server process.
Before public deployment, use a managed datastore and a dedicated authentication
service, HTTPS and rate limiting.

## Verify changes

Use Node 22 or newer. After npm install, run `node --test server.test.js`.
The tests start a loopback server on a free port and use a temporary fixture.
For browser checks, add two events, edit a title containing an apostrophe,
register a synthetic attendee, filter the roster by event and search by name.
Confirm that the event selection persists. Test Escape and Tab inside registration.

## How the data moves

```mermaid
flowchart TD
  A[Student browser] --> B[Express routes]
  C[Club admin] --> D[Session checks]
  D --> B
  B --> E[Validation and duplicate checks]
  E --> F[Local runtime JSON]
```

The portfolio sandbox simulates registration in memory. It never connects to the organizer roster.

## Automated checks

Open the [latest workflow](https://github.com/rishabh7565/CampusConnect/actions/workflows/registration.yml) and expand the test steps for coverage summaries. Coverage measures the code exercised by the tests. It does not guarantee correctness. Dependabot checks dependencies weekly. Review changes before merging.
