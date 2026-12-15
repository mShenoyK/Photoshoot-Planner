# Tandem

Mobile web carpool planner. Use Node 24. From carpool run npm ci, npm run build, then npm start with PIN_SECRET set to a persistent, high-entropy secret. Local development defaults to embedded PostgreSQL (PGlite) under data/. Set DATABASE_URL for managed PostgreSQL. Keep PIN_SECRET stable across deploys or existing PINs will stop working.

Run node smoke.mjs only against a fresh disposable local server on port 3000 with Chromium installed (set CHROME to its path). It creates four accounts and two rides.

## Render
Create a new Blueprint from mShenoyK/Photoshoot-Planner on branch carpool. Specify carpool/render.yaml as the Blueprint path. Leave FrameCraft's root Blueprint untouched. Review availability and free database expiration before applying. Upgrade or export before expiration for ongoing retention. Verify /health and repeat the mobile workflow with two accounts.

Times use local departure wall time for a single community. Drivers set capacity. One seat per passenger can be booked on each published ride. Unpublishing from My Rides cancels bookings, notifies passengers and hides the ride. Never-published drafts are available under Share A Ride. The latest saved ride supplies the default car. Anyone who registers can see published ride details including plates and photos. Four digits provide only 10,000 possible credentials and registration can reveal PIN availability. The per-IP limiter is per process. Restrict access to a trusted group and strengthen authentication before opening to the public.

## Administration
The first migration binds the admin role to the unique existing Mohith account by ID. Missing or ambiguous matches leave administration disabled. Later signups never receive this role automatically. Active means an unexpired session exists. Resetting a PIN revokes all sessions for that account. Verify identities before resetting credentials.

Add members individually in Admin. Only Core members can create, find and book Core rides. Removing a member unpublishes their restricted listings and releases their reserved Core seats. Everyone rides are unaffected. Existing routes are preserved.

## Notifications
Enable Push under Alerts on each signed-in device. On iOS 16.4 or later install to the Home Screen first. Device registrations expire with the login. Notify Me also works in-app without device permission. Date watches follow visible listings for that day and full ride watches follow openings until booking or opt-out. Drivers get bookings and cancellations with the final booking marked full. Confirmed passengers and ride watchers receive changes. Core access is checked before sending. Alerts contains up to 50 recent events from the last 30 days.

PostgreSQL stores the VAPID key pair. Protect database backups and preserve push_config during migrations. alerts.sql runs on startup and queues events atomically with ride changes. Delivery is best effort with retries while the service is awake. Web Push providers and device permissions determine receipt. Set the VAPID subject in server.ts to your service URL when hosting elsewhere.

## Deactivation
Admin → Deactivate User requires a notification choice, admin PIN and confirmation. Deactivation permanently removes all owned rides (including drafts and history) and the user's reservations. Other affected drivers and passengers receive upcoming trip alerts. The account remains disabled and its PIN reserved. Silent mode does not notify the target. Notify User attempts Web Push to currently signed-in subscribed devices and shows a notice on later PIN login attempts.
