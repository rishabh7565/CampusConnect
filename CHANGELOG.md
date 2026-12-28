# Changelog

## 1.0.0 · 2026-12-29

Search club events, register for a session and manage attendance lists with separate admin sessions.

- The same email can join different events. A duplicate for one event returns HTTP 409, even if the email uses different capitalization or extra spaces.
- Seven automated tests now run on Node 22 for pushes and pull requests to main. They use temporary data.
- The local demo stores registrations in a separate runtime file. Use sample data only and follow the README before considering public hosting.

[Watch the walkthrough](docs/demo/walkthrough.mp4) · [Implementation](https://github.com/rishabh7565/CampusConnect/commit/abf96a11267a7837af3dbe74f8f8dda5be756a38)
