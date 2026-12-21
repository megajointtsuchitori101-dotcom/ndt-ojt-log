# Contributing to the log checker

To report a calculation issue, make the smallest fictional log that reproduces it. Include the expected totals by method, the actual totals and the date interpretation you chose. For a print issue, include the browser version, paper size and page count. Keep real records, names and signatures out of issues, pull requests and test files.

## Local checks

- Open `index.html` directly. No build step or web server is required.
- Run `node --test` from the repository root with Node.js 24. Use [test/ledger.test.js](test/ledger.test.js) for parser and accounting cases.
- For the optional browser checks, make `playwright-core` available to Node and set `CHROME_PATH` to a local Chrome or Chromium executable. Run `node checks/browser.cjs`. It opens the local files with the network disabled and checks both A4 and Letter output.

## What to preserve

[The ledger](src/ledger.js) uses 1/300-hour units internally. A minute is five units and a hundredth of an hour is three. Sum exact durations before display rounding. Keep same-day duplicates and overlaps visible for a person to resolve, including overlaps across methods.

[The worksheet](src/worksheet.js) displays values as text. It keeps entries in memory only. Do not send cell contents to a server, persist them in browser storage or print them in diagnostic messages. Check that the blank printout stays blank even when a filled log is open.

Keep the [fictional CSV](examples/fictional-log.csv) and built-in example in sync. Include a regression test for any change to how hours count. Submit contributions under the [MIT License](LICENSE).
