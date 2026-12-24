# Set up playmd on Ubuntu

From an empty Ubuntu machine to a green `pnpm verify`. No desktop is needed: the browser tests run
headless.

> **Not run yet.** This page was written on Windows on 2026-12-24. The versions come from this repo; the
> Ubuntu commands are [unverified]. Whoever runs them first: correct what is wrong, then delete this note.

## What the repo needs

| Tool | Version | Used by |
|---|---|---|
| Node | 22.22 or later; use the 22 line, as CI does | everything |
| pnpm | 12.23.0, the `packageManager` in `package.json` | everything |
| Google Chrome, or another Chromium | any recent one; last tested with Chrome 159 | `pnpm test:browser`, `pnpm test:docs` |
| `python3` | 3 | the hook in `.claude/settings.json` |
| `git`, `bash` | any | the repo, the Spec Kit scripts |

`pnpm test:docs` also needs port 18113 free.

## Steps

1. Install the system packages.

   ```sh
   sudo apt update
   sudo apt install git python3 wget ca-certificates
   ```

2. Install Node 22 from a source you trust, then check it. Download first and read before you run: this
   repo's rules forbid `curl … | bash` (`.claude/rules/common/security.md`).

   ```sh
   node -v    # v22.22.0 or later
   ```

3. Install pnpm. If Node was installed for the whole system, this needs `sudo`.

   ```sh
   npm install --global pnpm@12.23.0
   pnpm -v    # 12.23.0
   ```

4. Install Chrome. This package is for x64; on ARM install a Chromium instead, and set `PLAYMD_BROWSER` to
   the path of its executable.

   ```sh
   wget https://dl.google.com/linux/direct/google-chrome-stable_current_amd64.deb
   sudo apt install ./google-chrome-stable_current_amd64.deb
   ```

5. Clone, and check that S4 is there.

   ```sh
   git clone https://github.com/timezlab/playmd.git
   cd playmd
   ls packages/plugin-params
   ```

   If that folder is missing, the work was not pushed from the old machine. Stop here: everything after
   2026-12-08 exists only there.

6. Install the dependencies. `--frozen-lockfile` keeps to the versions that were checked.

   ```sh
   pnpm install --frozen-lockfile
   ```

7. Run every check, then the build.

   ```sh
   pnpm verify
   pnpm build
   ```

   Compare the result with [the handover](../handover-2026-12-24.md#what-was-checked).

## See the docs app from another computer

> **Warning:** keep the server on `127.0.0.1`, as below. Next.js listens on every address unless it is
> told not to, and this app has no login.

On the server, after `pnpm build`:

```sh
pnpm --filter @playmd/docs build:app
pnpm --filter @playmd/docs start:app --hostname 127.0.0.1 --port 3000
```

On your own computer, then open `http://localhost:3000` and `http://localhost:3000/params`:

```sh
ssh -L 3000:127.0.0.1:3000 <user>@<server>
```

## When something fails

| What you see | Cause and way out |
|---|---|
| `Install Chrome or Edge, or set PLAYMD_BROWSER …` | No browser was found. Do step 4, or set `PLAYMD_BROWSER`. |
| `Permission denied` on `.specify/scripts/bash/*.sh` | The scripts lost their executable bit, which can happen in a copy made through Windows. `git ls-files -s .specify/scripts/bash` must say `100755`. Run `chmod +x .specify/scripts/bash/*.sh`. |
| A time check of `pnpm test:browser` fails | Some checks measure time: a slider must follow within 100 ms, a document open within a second. Run them alone with nothing else busy: `PLAYMD_SUITE=params node packages/react/test-browser/run.mjs`. If they still fail, the machine is slower than the one the limits were set on; record it, and do not raise a limit to make it pass. |
| `bundle.test.ts` fails on 330,722 bytes | The page without parameters has 88 bytes left under its limit. See [the handover](../handover-2026-12-24.md#what-the-next-session-should-know). |
| Lint or the gates test fails when both run at once | The gates test writes probe files that lint then reads. Run one after the other. |

## Later, for S6

S6 runs C and Python in a sandbox. The candidate that needs no account is `bwrap`, which is Linux only and
needs unprivileged user namespaces ([spike S0, question 7](../reference/spike-s0.md#7-isolation-provider)).
Recent Ubuntu releases restrict those through AppArmor [unverified]. Find out early:

```sh
sudo apt install bubblewrap
bwrap --ro-bind / / --unshare-net true && echo works
```
