<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## After every completed change in this repository

When a code or data change in this repository is finished, run these commands in order from `C:\Users\PC\Desktop\scone-tea-party-mock` only:

1. `npx tsc --noEmit`
2. `npm run lint`
3. `npm run build`

If any command fails, stop. Do not commit or push.

If all three succeed, stage the intended files, commit with a clear message, and push to `origin/master` on `https://github.com/cgreen936-beep/scone-tea-party-test.git` so Vercel rebuilds `https://scone-tea-party-test.vercel.app`.

Keep that push inside this repository:

- Never commit `.env.local` or any other env file.
- Never stage `data/wix-snapshot.json` or `data/wix-menu-catalog.json` unless the user explicitly asked to change those files.
- Do not modify Unreal Paintball, Supabase, or any other project.
- Do not send write or mutation requests to the live Wix site.
- Do not print secret values in chat, logs, or commits.
- Do not use em dashes or en dashes in code, UI copy, labels, or comments.
