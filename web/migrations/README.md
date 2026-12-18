Schema changes after the 2026-12-18 baseline (sql/init.sql, which stays as it is).

- One file per change: `NNNN-what-it-does.sql`, numbered after the last one.
- `npm run migrate` applies new ones to the dev database; shipping applies them on the server
  before the app is updated, each in a transaction, once.
- The app version still running must work with the new schema (add first, remove a release later).
- A file whose first line is `-- no transaction` runs on its own, for one statement that can't run in
  a transaction, such as `create index concurrently`.
