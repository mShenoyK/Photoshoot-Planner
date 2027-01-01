# Biscuddle

Use Node 24 and npm ci. Set PRATHIKSHA_PIN and MOHITH_PIN to distinct six-digit strings in the process environment before the first npm start. Open http://localhost:3000. Both accounts work with bakery records. Each account can change its PIN through the profile menu. Mohith can reset either PIN. Choose Create account, select your invited profile, enter the assigned invitation code and confirm your new six-digit PIN. Registration opens the Studio immediately. The invitation cannot be reused. Choose Sign in for subsequent visits. Admin resets for Prathiksha also require a new PIN. Store the bootstrap variables privately. Existing personal PINs remain valid. Each account has a separate saved chat history.

Local runs use bakery.sqlite. Keep it private and backed up. Set DATABASE_URL for PostgreSQL. The app stores one versioned JSON record for a small bakery. Reload on a concurrent change. Use one service instance because sessions and attempt limits are in memory. Five failed sign-ins trigger a 15-minute cooldown. For internet use, restrict access to trusted users at the network layer and configure backups.

## Workflow

1. Start in Recipes. Enter batch yield, baked weight per cookie and each measured ingredient. New names create pending inventory rows. Select the recipe in Stock and tap each ingredient to set pack details, stock and threshold. Mass, volume and pieces stay separate. A teaspoon is 5 ml and a tablespoon is 15 ml. Use a scale for dry ingredients.
2. Use View recipe to check costs. Add work minutes and hourly rate, LPG grams and cost per kg, oven and refrigeration kWh and tariff, equipment cost divided by recovery batches, and packaging. Allocate shared equipment only once across all intended batches. Default usage is zero. Replace the 30 g example with actual baked weight. The lower recommendation is the larger of cost divided by one minus target margin and the low comparison price by weight. The upper recommendation uses the high comparison price, or 10% over the target if it exceeds the comparison. Both round up to whole rupees. The editable ₹1.42–₹2.31/g comparison comes from Indian retail listings linked in the calculator. Enter local home bakery quotes for a closer comparison. Price changes apply to new bookings only.
3. Book one recipe per order. Booking snapshots ingredient quantities and cost, scaled proportionally. Start baking to deduct stock. Only booked orders can be cancelled. Check before advancing.
4. Select a day in Planner to review open orders, quantities and tasks. P&L counts delivered sales by due date. Select bars for date ranges and open orders for cost details. Log costs outside recipes separately to avoid double counting.
5. Ask uses local rules, with no external model. Try “Orders tomorrow”, “What needs restocking?”, “Sales trend”, “Flour price history”, “Profit this week” or “Best sellers 2026-01”. Check the scope in the response. Complex filters and arbitrary phrasing may not be understood.

## Deployment

The biscuddle branch is an independent project with its own root and history. Keep Biscuddle changes on this branch. Never merge into main or carpool. Render uses the Biscuddle Blueprint in Singapore. Manage the existing Blueprint instead of creating another database. It specifies a paid 1 GB Basic PostgreSQL database and free web service. The database accepts internal connections only. Check /healthz for database readiness. Local changes and preview data are separate from production.

Run node persistence.test.mjs for restart and account tests. Run npm test with Chromium installed (set CHROME to the browser executable if needed). Tests use an isolated in-memory database.

## Mobile Studio

Use Add to Home Screen in Safari or Install in supported browsers over HTTPS. The service worker only provides a retry page for failed navigation. It never stores account responses, PINs or bakery records. A connection is required to read or save data. On phones, drag the drawer header down, use Back, tap outside or press Close to dismiss. Unsaved edits require confirmation.

Run node mobile.test.mjs to exercise the phone and desktop layouts, touch dismissal, draft protection and offline fallback.

## Baking and electricity

The preset uses the [Bosch HBF011BR1I specification](https://media3.bosch-home.com/Documents/specsheet/en-IN/HBF011BR1I.pdf) and its 2,850 W connection rating. Enter actual preheat minutes once per batch. Zero assumes an already hot oven. Baking minutes use the midpoint per load. The heater fraction defaults to an assumed 40% at 180 °C and scales with temperature above 25 °C up to 100%. Mode is a recipe note. For better accuracy enter metered kWh for the entire batch.

The [MESCOM schedule](https://mescom.karnataka.gov.in/uploads/media_to_upload1753185199.pdf) supplies base energy charges for FY 2025–26 through 2027–28. The server applies the fiscal year in India when saving a recipe. Reopen and save to update a saved rate. Use a custom bill rate for other periods or adjustments. The oven and refrigerator share the rate. Check the tariff category on your bill.

## Ask and advice

Ask computes factual replies and pricing scenarios locally from the latest signed-in records. Recommendations are separated from recorded results. A box scenario assumes the saved baked weight and recipe costs, with no extra per-box fee. Delivered orders are evaluated by due date. Current recipe margins and weights are comparisons, not historical measurements.

Compatible browsers can use the built-in Prompt API for optional on-device commentary. When the browser offers a model download, the user can enable it on Ask. Without a model the record analysis and built-in suggestions still work.

For optional remote advice on other devices, set OPENAI_API_KEY as a private Render environment variable and optionally OPENAI_MODEL (default gpt-4.1-mini). Enabling this sends the advice question, previous advice question if applicable and a summary of relevant records to the OpenAI Responses API with store disabled. This may incur API charges. Do not put keys in the repository. Timeouts and missing credentials leave the local answer intact.

Run node advice.test.mjs for pricing, missing-data and simulated model tests.
