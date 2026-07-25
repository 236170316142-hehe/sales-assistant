# TODO - Frontend live on Cloudflare Tunnel

## Plan
- [ ] Ensure only one `apps/api` instance is running on port 4000 (avoid EADDRINUSE).
- [ ] Start `apps/web` locally on port 3000 and confirm it can reach `NEXT_PUBLIC_API_BASE_URL`.
- [ ] Set up Cloudflare Tunnel (or ngrok) for `apps/web` so it is reachable publicly.
- [ ] Deploy the same setup for tunnel dev: expose the frontend over HTTPS and point `NEXT_PUBLIC_API_BASE_URL` to the public API tunnel URL.
- [ ] Provide exact commands for starting both tunnels and Next dev.

## Status
- [ ] Backend Twilio token 500 fixed (server change applied).
- [ ] Frontend still not hosted/run publicly (current task).

