# Contributing to CampusConnect

Search existing issues first. For a large change, describe the use case before starting. Fork the project and create a branch from main.

Use fictional events and temporary rosters. Cover both the same-event duplicate and a valid second event.

## Check your change

Use Node.js 22. Run from the project root.

```sh
npm ci --ignore-scripts
node --test --experimental-test-coverage server.test.js
```

Keep the pull request focused. Include a regression test for a bug, the checks you ran and a screenshot for visible changes. Use synthetic examples only. Leave secrets, local databases and coverage output out of Git.
