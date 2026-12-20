# Biscuddle

Use Node 24 and npm ci. Set PRATHIKSHA_PIN and MOHITH_PIN to distinct six-digit strings in the process environment before the first npm start. Open http://localhost:3000. Both accounts work with bakery records. Each account can change its PIN through the profile menu. Mohith can reset either PIN. Initial PIN variables only seed an empty database.

Local runs use bakery.sqlite. Keep it private and backed up. Set DATABASE_URL for PostgreSQL. The app stores one versioned JSON record for a small bakery. Reload on a concurrent change. Use one service instance because sessions and attempt limits are in memory. Five failed sign-ins trigger a 15-minute cooldown. For internet use, restrict access to trusted users at the network layer and configure backups.

## Workflow

1. In Stock, add each ingredient in g, ml or pieces. Enter pack size and price in INR. Update stock with the new total after purchases.
2. In Recipes, enter quantities for one batch, yield and extra batch costs. Suggested price rounds up cost divided by one minus the target margin. Enter the actual price to save.
3. Book one recipe per order. Booking snapshots ingredient quantities and cost, scaled proportionally. Start baking to deduct stock. Only booked orders can be cancelled. Check before advancing.
4. Select a day in Planner to review open orders, quantities and tasks. P&L counts delivered sales by due date. Select bars for date ranges and open orders for cost details. Log costs outside recipes separately to avoid double counting.
5. Ask uses local rules, with no external model. Try “Orders tomorrow”, “What needs restocking?”, “Sales trend”, “Flour price history”, “Profit this week” or “Best sellers 2026-01”. Check the scope in the response. Complex filters and arbitrary phrasing may not be understood.

## Deployment

The biscuddle branch is an independent project with its own root and history. Keep Biscuddle changes on this branch. Never merge into main or carpool. In Render select the biscuddle branch explicitly when creating a Blueprint and enter both PIN variables privately. The current Render workspace already uses its free database allowance. Confirm capacity before applying this Blueprint and review expiry. Free PostgreSQL is for evaluation and can expire. Choose durable storage and backups before recording live orders. The Blueprint starts with empty records and does not transfer local data.

Run npm test with Chromium installed (set CHROME to the browser executable if needed). Tests use an isolated in-memory database.
