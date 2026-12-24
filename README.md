# OSADHO date and time

A local TypeScript preview for validating dates, resolving wall times in named zones and formatting deadlines. Publication is disabled. Copyright (c) 2026 OSADHO. Licensed under the [MIT License](LICENSE). See [attribution and third-party notices](NOTICE.md).

The planned GitHub destination is `chsingh-osadho/osadho-date-time` on `main`. The local workflow only verifies a candidate build.

See the [security policy](SECURITY.md) for private reporting instructions and response targets.

## Try it locally

Use Node 24 with full Intl data and npm 11. Run the following from the checkout root.

```sh
npm ci --ignore-scripts
npm test
node -e "const t = require('./dist'); console.log(t.instant('2026-12-20T18:00:00+05:30'))"
```

The example prints `2026-12-20T12:30:00Z`. An instant requires an explicit offset and seconds. Up to six fractional digits are preserved. A wall time needs a calendar date and a named zone. Inspect the preview before committing to an instant, especially when a daylight saving transition repeats or skips a local time.

```js
const { preview, plainDate, localTime } = require('./dist')
const choices = preview(plainDate('2027-11-07'), localTime('01:30'), 'America/New_York')
console.log(choices)
```

The package root exposes client-safe validation, zones, clocks and display utilities. The server export contains one-time resolution, recurrence, quiet intervals and staffed deadlines. Keep it out of client bundles. Locale data and time zone rules vary by runtime. Reconfirm corrected previews after rule changes.

## Standalone integration fixtures

Use Python 3.10+, pnpm 10 and npm on a Unix-like system. Download the two public runtime archives with the following command. The harness verifies their integrity against the lockfile. No other checkout is needed.

```sh
npm pack --ignore-scripts @js-temporal/polyfill@0.5.1 jsbi@4.3.2
npm run fixtures
npm run pack:candidate
```

The tests use a temporary loopback registry, synthetic consumers and disposable lockfiles. They exercise all six exports, two frozen installs per consumer, registry refusal and outage handling, and rollback. The last command creates a private review tarball from fresh compiler output. The source-only scripts and development dependencies are excluded from the packed manifest.

Set CHROME to an absolute Chromium executable path before running the fixtures to include offline value comparisons, client bundle checks and multilingual React hydration. Set HERMESC as well for optional bytecode compilation. These checks do not establish physical device compatibility.

## Attribution and status

The generated time zone spellings in src/aliases.ts use public-domain IANA time zone data, version 2026f-rearguard. The generator in scripts/aliases.py reads tzdata.zi and zone.tab and consults Node Intl. Review changes to generated data before adopting a new version. See [IANA time zone data](https://www.iana.org/time-zones).

This preview depends on @js-temporal/polyfill and jsbi. The package lock records dependency versions, integrity and license metadata. Third-party materials retain their own terms.
