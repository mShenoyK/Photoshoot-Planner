# Tandem

Mobile web carpool planner. Use Node 24. From carpool run npm ci, npm run build, then npm start with PIN_SECRET set to a persistent, high-entropy secret. Local development defaults to embedded PostgreSQL (PGlite) under data/. Set DATABASE_URL for managed PostgreSQL. Keep PIN_SECRET stable across deploys or existing PINs will stop working.

Run node smoke.mjs only against a fresh disposable local server on port 3000 with Chromium installed (set CHROME to its path). It creates a test account and ride.

## Render
Create a new Blueprint from mShenoyK/Photoshoot-Planner on branch carpool. Specify carpool/render.yaml as the Blueprint path. Leave FrameCraft's root Blueprint untouched. Review availability and free database expiration before applying. Upgrade or export before expiration for ongoing retention. Verify /health and repeat the mobile workflow with two accounts.

Times use local departure wall time for a single community. Seat counts are posted by the driver. There are no reservations. Anyone who registers can see published ride details including plates and photos. Four digits provide only 10,000 possible credentials and registration can reveal PIN availability. The per-IP limiter is per process. Restrict access to a trusted group and strengthen authentication before opening to the public.
