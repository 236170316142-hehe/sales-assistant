Sales Assistant — Moodboard & Design Brief

Goal
- Move to a modern, professional dark dashboard with high-contrast neon accents.
- Focus: clarity for call intelligence (transcript, suggestions), quick actions for reps, minimal visual noise.

Core Visual Tokens
- Primary: Emerald neon — #3EE3A0 (accent)
- Secondary: Sky blue — #63B3FF (highlights)
- Background: Deep charcoal — #050708
- Panels: Glassy black/green tints (rgba variants)
- Accent red: #EF4444 for error/live indicators

Typography
- Inter (variable weights): headings: 700-800, body: 300-400
- Sizes: 16px base, 20-28px H1/H2, 14px body, 12px captions

Spacing & System
- Base spacing: 8px step (8, 12, 16, 24, 32, 40)
- Border radius: 10-24px for cards, 6px for controls
- Elevation: soft drop shadows with glass blur for panels

Components & Patterns
- Header: compact, left-aligned brand, right side for env and actions.
- Sidebar: narrow (280px) with compact nav, active states with neon glow.
- Hero: concise headline, single CTA, supporting illustration on the right.
- Cards: glass-panel with subtle gradient and thin border; use iconography.
- Live Console (DailyCall): 3-column layout collapsed on mobile, tactile controls, large live-dot and timer.
- Transcript: scrollable log with separator and speaker badges.
- Suggestions: actionable chips with 'Use' CTA and accepted state.

Micro-interactions
- Button hover: scale 1.02, soft glow
- Live dot: pulsing animation
- Accepted suggestion: subtle pop animation
- Focus-visible: 3px ring with translucent emerald

Accessibility
- WCAG AA contrast for all text (brighten grays where needed)
- Keyboard focus support and aria-live for transcript
- Responsive stacking for mobile/tablet

References
- Gong, Aircall, Intercom, Stripe dashboard — for density, clarity, and micro-interactions.

Next steps
1. Implement design tokens in Tailwind (done).
2. Replace hero with polished version (next patch).
3. Iterate on DashboardClient cards and `DailyCall` components.
4. Visual QA screenshots for desktop/tablet/mobile.

Notes
- If you have a logo or exact brand colors, add them to the token list.
- For production Twilio + Deepgram, we'll isolate keys in env and handle feature flags.
