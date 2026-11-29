# Tandem household wallet

A shared CAD wallet for Mahnaz and Khashayar. Each expense has a payer, a budget owner and a category/subcategory. A shared purchase uses only the Shared allowance, even if one partner pays from their own account. Both partners’ earnings fund one household total. The income breakdown shows who earned each amount.

## Try it

Use Node 22.13 or later. From the project directory run `npm run dev` and open the printed address. With no Supabase configuration the local server opens a sample wallet stored in this browser. `node scripts/demo.js` generates an offline HTML edition with sample data. Open it in a browser. Use sample details there. The online edition starts at sign-in and uses only the database.

Use **Budgets → Set a limit** for Shared, Mahnaz or Khashayar in the selected month. Add category limits for more detail. **Add category** can create a new pair or add a subcategory to an existing category. Under **Transactions**, record income or an expense. Choose whose allowance an expense uses separately from who paid.

**Scan receipt** accepts a phone photo. With AI enabled the server sends a resized JPEG and your category list to OpenAI. Choose the payer and scan. Clear CAD purchases save automatically. Mixed receipts and uncertain details open for correction before saving. Closing a review discards the draft. Rescanning the identical processed image uses the same entry ID. One receipt creates one entry. Enter separate amounts manually for purchases split across budgets. Unclear or foreign currency totals require a CAD amount. **Insights → Generate advice** sends monthly aggregates and limits to the provider.

## Connect the live database

1. Create a dedicated Supabase project. Run `db/schema.sql` once in its SQL editor. The migration seeds the categories only. Row-level security restricts access to the two household members.
2. Run `db/household-registration.sql` in the SQL editor. Registration is restricted to the two household email addresses. Each new Auth user receives the matching household membership.
3. Leave email confirmation enabled. Each partner selects **First visit? Create account** on the wallet login page, chooses a password of at least 12 characters, confirms the email from Supabase, and returns to sign in. In Authentication → URL Configuration set the Site URL to the final wallet HTTPS URL before registration.

4. Copy `.env.example` to `.env.local` for local connected use. Set `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` from the project's Connect panel. The backend uses a publishable key and each signed-in user's access token. Keep service-role keys out of this application.
5. For automatic receipt reading and advice, set `OPENAI_API_KEY`. The default vision model is `gpt-4.1-mini`. Optionally override `OPENAI_MODEL` with a Responses API model supporting image input and strict JSON schemas. AI usage may incur provider charges. Manual recording works without an AI key.

## Deploy privately maintained source to Vercel

Create a **private personal GitHub repository** and push this source. Keep `.env.local`, user passwords and receipt photos out of Git. From Vercel, import the private repository and choose the Other framework preset. The included configuration builds the static frontend and a Node function at `/api/wallet`. Set the environment variables above for Production, then deploy. Environment changes take effect after redeployment. Use a separate test database if enabling Preview deployments with data access.

Both partners can then use the same HTTPS address on their phones. They sign in separately. The transaction list refreshes on load, when the tab regains focus, and after a save. The sample wallet never migrates into the live database.

## Verify

Run `npm test` and `npm run build`. Once connected, sign in on two devices. Set distinct budgets, record a shared grocery purchase paid by one person and confirm that only Shared spending moves. Confirm a corrected receipt appears once and that a cancelled draft never appears. Check the payment provider’s usage dashboard after the first AI request.

