# przybytek.com

Personal homepage — portfolio, blog, and contact. Built with Next.js 15, Tailwind CSS v4, and exported as a static site and deployed to AWS via CDK (S3 + CloudFront, with a Lambda for the contact form).

## Project structure

```
homepage/
├── apps/
│   └── web/              # Next.js 15 app (the website)
│       ├── app/          # Pages (App Router)
│       ├── components/   # Shared UI components
│       ├── content/blog/ # MDX blog posts
│       ├── data/         # Static data (projects list)
│       └── lib/          # Utilities (MDX reader)
├── infra/                # AWS CDK stack (all cloud resources)
│   └── lambda/contact/   # Contact form handler (sends email with SES)
└── .github/workflows/    # CI/CD — auto-deploy on push to main
```

## Quick start (local dev)

**Prerequisites:** Node.js 22+, pnpm (`npm install -g pnpm`)

```bash
# 1. Install all dependencies (run once from repo root)
pnpm install

# 2. Start the dev server
cd apps/web
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000).

## Available commands

| Command | Where to run | What it does |
|---------|-------------|--------------|
| `pnpm install` | repo root | Install all dependencies |
| `pnpm dev` | `apps/web/` | Start local dev server with hot reload |
| `pnpm build` | `apps/web/` | Production build (also run by CI) |
| `pnpm lint` | `apps/web/` | Lint all TypeScript/TSX files |
| `pnpm synth` | `infra/` | Preview AWS CloudFormation changes |
| `pnpm deploy` | `infra/` | Deploy infra to AWS |

> See [usage.md](usage.md) for detailed walkthroughs of each task.

## Commit messages

Commits follow [Conventional Commits](https://www.conventionalcommits.org/): `<type>(<scope>): <subject>`, e.g. `fix(deploy): run standalone server from monorepo path`.

- `pnpm install` sets up a husky `commit-msg` hook that runs commitlint and rejects non-conforming messages.
- It also sets `.gitmessage` as the commit template, so `git commit` (without `-m`) opens a guide listing the allowed types.

## Tech stack

| Layer | Tech |
|-------|------|
| Framework | Next.js 15 (App Router, static export) |
| Styling | Tailwind CSS v4 |
| Blog | MDX files in `content/blog/` via `next-mdx-remote` |
| Email | AWS SES, sent by a Lambda behind `/api/contact` |
| Cloud | S3 + CloudFront + Lambda + Route 53 (about $1/month) |
| IaC | AWS CDK v2 (TypeScript) |
| CI/CD | GitHub Actions (OIDC auth → static build → CDK deploy) |
| Monorepo | pnpm workspaces + Turborepo |

## Contact form

The site has no server, so the form posts to `/api/contact`, which CloudFront sends to a Lambda (`infra/lambda/contact/index.mjs`). The Lambda emails the message to `hello@przybytek.com` with SES. Its settings are in `infra/lib/homepage-stack.ts`; the web app needs no environment variables.

`/api/contact` only exists on the deployed site, so sending a message from `pnpm dev` fails. Everything else works locally.

## Deployment

Deployment is **automatic** — push to `main` and GitHub Actions will:
1. Build the static site (`apps/web/out`)
2. Run `cdk deploy`, which uploads it to S3, updates the contact Lambda and clears the CloudFront cache

For manual deploys or first-time setup see [usage.md](usage.md).

## License

Copyright © 2026 Brian Przybytek. All rights reserved.

This software and its source code are proprietary. No part of it may be copied, modified, distributed or used without the prior written permission of the copyright holder.
