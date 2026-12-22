# Security

## Report a problem

Write to support@weirapp.io with "Security" in the subject. Say what you found, how to repeat it and
what it could lead to. Please do not open a public issue for it. We normally answer within three working
days and tell you when it is fixed.

Please do not read or change other people's data while you test, and do not send so many requests
that the service slows down for others.

## What this repository contains

- Manifests, a skill and configuration files that point AI apps at one address,
  `https://api.weirapp.io/mcp`. They hold no keys and run no code.
- A command line (`cli/`) and store packages (`apify/`, `dify/`) that call `https://api.weirapp.io`
  and nothing else.

The server itself is hosted by Weir and is not in this repository.

## How access works

- AI apps sign in with OAuth 2.1 and PKCE in the browser. The app holds the token; there is no key to
  paste. Access can be removed at any time at https://weirapp.io/dashboard/keys.
- Programs use an API key in the `Authorization` header. Keys can be revoked in the dashboard. The
  command line keeps the key in your own config folder, readable only by you.
- The data tools are read-only and annotated as such. Weir reads public X (Twitter) data and never
  posts, likes, follows or sends messages.
- What is stored, and for how long: https://weirapp.io/privacy
