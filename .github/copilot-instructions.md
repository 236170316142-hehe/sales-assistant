# Sales Assistant Workspace

- Monorepo with `apps/web` for Next.js and `apps/api` for the Node.js backend.
- Frontend is intended for Vercel; backend is intended for Render.
- Shared types and demo pipeline shapes live in `packages/shared`.
- Keep changes small and consistent with the existing app router, Express, and TypeScript setup.
- Prefer updating the shared workflow, backend pipeline, and frontend dashboard together when adding product behavior.
- Use environment variables from the `.env.example` files and avoid hardcoding provider credentials.