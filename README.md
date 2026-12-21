# NDT OJT Log Checker

Check NDT on-the-job training hours offline. Flag duplicate entries and overlapping shifts, review totals by inspection method and print a summary for your supervisor.

By [QualityNDT](https://quality-ndt.com/). Use this worksheet for one trainee’s nondestructive testing (NDT) log at a time.

**[Open the related training hours planner at QualityNDT](https://quality-ndt.com/pages/ndt-training-hours#ojt-log)** · [Sample CSV](examples/fictional-log.csv) · [Contributing](CONTRIBUTING.md)

## Find the extra hour

1. Download the repository as a ZIP and extract the whole folder. Open **`index.html`** in a browser with JavaScript enabled. Keep the `src` and `examples` folders next to it.
2. Select **Load fictional example**. Two UT entries add up to four confirmed hours. The same one-hour MT entry appears twice, so both copies need review.
3. Choose **Exclude** on row 4. One pending MT hour remains. **Restore** brings the duplicate back.
4. Choose **Print review** to see what the supervisor would receive. **Reset log** clears the sample so you can start your own worksheet.

Use **Print blank sheet** for a paper log. Print or save your review before reloading or closing the page. The app keeps entries in memory, with no server, account, analytics or browser storage. Leave out names, employer details, job IDs and customer information. Protect the original log and any printed or saved copies.

![A fictional log shows four confirmed UT hours and two MT hours flagged for review.](docs/preview.png)

## Check a log

Use **One entry** or **Paste rows**. A paste replaces the current log and method totals after you confirm. Copy the following seven columns from a spreadsheet, or use commas or semicolons. Leave unused cells empty.

```csv
Date,Method,Start,End,Hours,Activity,Status
2026-03-16,UT,08:00,10:30,,Thickness practice,confirmed
2026-03-17,MT,,,1.5,Field checks,pending
```

| Field | Accepted values |
| --- | --- |
| Date | Prefer YYYY-MM-DD. For ambiguous US or European dates, choose the intended date on the row. |
| Method | UT, VT, PT, MT, RT, ET or IR |
| Start and End | Same-day 24-hour times. Split an overnight shift at 24:00 and resume at 00:00 on the next day. |
| Hours | Up to 24 hours per entry, with up to two decimal places. Use hours when times are unavailable. If both are present the checker compares them. |
| Activity | A short description of up to 80 characters. Quote a cell containing a separator. |
| Status | `pending` or `confirmed`. Use confirmed only for entries already verified by a supervisor. |

Keep a paste to 100 entries and 32 KiB, one entry per line. The checker refuses formula prefixes, control characters and malformed cells. It flags overlapping times even across different methods. If two rows on one day lack enough timing information to rule out overlap, compare the original records.

**Logged** includes pending and flagged time with a recognizable method and usable duration. Excluded rows stay visible and contribute zero. Compare each method with its total on the original log. Resolve flagged rows before relying on any total.

For a one-minute entry, the worksheet keeps the full minute. It accepts both 0.01 h (rounded down) and 0.02 h (nearest hundredth) when checking an entered duration or total. If you have start and end times, the worksheet uses those to add up the log. It rounds down only when showing how much confirmed time you could report to two decimal places.

A range such as `#2–#8` refers to every row from 2 through 8. The review keeps each original entry visible. Compare those rows against the signed log before excluding a duplicate.

The worksheet cannot verify a signature, decide which hours qualify, award certification or replace an employer's written practice. Keep the signed log as the record of experience.

## Development and reuse

Run `node --test` from the repository root with Node.js 24. No package installation is needed for the app or the unit tests. See [Contributing](CONTRIBUTING.md) for the optional browser checks.

The code, blank worksheet and fictional sample are available under the [MIT License](LICENSE).
