# Tandem: an AI-powered household budget app

**Tandem** is a shared budgeting app for couples and households. Take a photo of a receipt and the AI turns it into clean, categorized expenses. It also reviews your month and tells you which purchases you could skip next time.

I built it to replace the spreadsheet my partner and I used for our household budget. It runs on our phones every day as an installable web app.

## 🎬 Watch the demo

[![Watch the Tandem demo on YouTube](docs/screenshots/video-thumbnail.png)](https://youtu.be/eZ2dmVuoHog)

▶️ **[Watch the 1-minute demo on YouTube](https://youtu.be/eZ2dmVuoHog)**

![Tandem overview](docs/screenshots/overview.png)

> The screenshots show the built-in **sample wallet**, with made-up people (Sara and Alex), amounts and receipts.

---

## ✨ AI features

### 📸 Receipt and card statement scanning

Snap a photo of a receipt, or a screenshot of a card statement, and Tandem fills in the expenses for you.

<img src="docs/screenshots/receipt-review.png" alt="AI receipt review" width="380" align="right">

- **One expense per item.** A Costco receipt becomes separate entries, so groceries and household supplies each go to the right place.
- **Readable names.** Cryptic receipt codes such as `ORG OLIVE OIL 2PK 491052` become *"Organic olive oil, 2-pack"*.
- **Budget, category and Need/Want are chosen for you.** Each item gets a category and subcategory, the right budget (Shared or one partner's), and a *Need* or *Want* label.
- **Discounts are handled.** Coupon and instant-savings lines are merged into the item they belong to, and the items are checked against the receipt total.
- **Card statements work too.** Every line keeps its own date, and payments and refunds are left out.
- **Currency-aware.** Amounts default to CAD. Receipts that clearly print another currency are converted with that day's exchange rate.
- **It learns from you.** Household rules (for example "coffee beans → Groceries, Shared"), a note for each scan, and your past corrections all guide the next scan.
- **Safe by design.** You always review uncertain items before they are saved. A duplicate check, a date check (for receipts outside the current budget month) and clear messages for missing fields stop silent mistakes.

<br clear="right">

### 🤔 "Was it necessary?" spending review

One click and the AI looks at every purchase in the current budget month:

- **Could skip next time:** the purchases that look unnecessary, biggest savings first. Each one has the reason and one concrete tip.
- **Smart buys:** things worth buying because they save money over time.
- **Need/Want labels:** suggested for any expense you haven't labeled yet. You can apply them all with one click.
- **One-tap actions:** *Mark as want*, or *Flag to return* so the item shows up in **Needs attention**.

![AI necessity review](docs/screenshots/ai-necessity.png)

### 💡 Budget advice

The AI compares this month with your average of the 3 months before. It names the biggest changes in dollars and percent and suggests one practical action for each. When the month is still in progress, it compares fairly by scaling the average to the days so far.

### How the AI is built

- **OpenAI Responses API with strict JSON schemas**, so every answer has a fixed, validated shape.
- **The server checks every AI answer** before it reaches the screen. Amounts are parsed safely, unknown categories fall back to *Other / General* with a note, and results are matched back to real records by reference.
- **Prompt-injection aware:** receipt text, item names and labels are treated as data, never as instructions.
- **Privacy:** only what each task needs is sent: a resized receipt photo and your category list, or item names, categories and amounts for the review. Monthly advice uses totals only.

---

## 🧾 Everyday budgeting features

| | |
|---|---|
| **Shared and personal budgets** | Each expense uses one budget: *Shared*, or one partner's. Who paid is tracked separately from whose budget it uses. |
| **Budget months that match payday** | Months run from the 25th to the 24th and are named after the month they end in. |
| **Category limits** | Set default limits (for example Groceries $800) or limits for one month only, with progress bars. |
| **Needs vs wants** | See how this month splits between needs, wants and unlabeled spending. |
| **Flags and notes** | Flag expenses to *Return*, *Reimbursement* or *Follow up*, add a note, and see them all under **Needs attention** until you mark them done. |
| **Monthly snapshot** | Income, spending, net, daily pace, every budget and category, and the biggest expenses, all in one place. |
| **History and trends** | 12-month charts for income vs spending, shared vs personal, and spending by category, plus a category trend table. |
| **Alerts** | Warnings when a budget gets close to its limit, with optional browser notifications. |
| **Savings goals** | Track targets and progress. |
| **Recurring bills and income** | Rent, subscriptions and pay are added automatically every month. |
| **Reports and export** | Search any date range and download a CSV (including Need/Want, flags and notes). Full backup export. |
| **Installable** | Works as a phone app (PWA), with an offline-friendly service worker. |

<p>
  <img src="docs/screenshots/snapshot.png" alt="Monthly snapshot" width="49%">
  <img src="docs/screenshots/categories.png" alt="Categories compared with the usual" width="49%">
</p>

![12-month history](docs/screenshots/history.png)

<img src="docs/screenshots/mobile.png" alt="Tandem on a phone" width="300">

---

## 🛠 Tech stack

- **Frontend:** vanilla JavaScript, HTML and CSS. No framework, installable PWA, hand-built charts.
- **Backend:** a Node.js serverless function on **Vercel** (`/api/wallet`).
- **Database and auth:** **Supabase** (Postgres + Auth) with **row-level security**. Each request uses the signed-in user's own token; the app never uses a service-role key.
- **AI:** **OpenAI** Responses API (vision + structured outputs), default model `gpt-4.1-mini`.
- **Exchange rates:** [Frankfurter](https://frankfurter.dev) API.
- **Tests:** Node's built-in test runner, 27 tests covering money parsing, budget months, validation and the AI pipelines (with mocked responses).

```mermaid
flowchart LR
  A[Phone / browser<br>PWA] -->|HTTPS, session cookie| B[Vercel function<br>/api/wallet]
  B -->|user's own token| C[(Supabase<br>Postgres + RLS)]
  B -->|strict JSON schema| D[OpenAI<br>Responses API]
  B --> E[Frankfurter<br>exchange rates]
```

### Security notes

- Sessions use `HttpOnly; SameSite=Strict` cookies.
- Row-level security in Postgres: only household members can read or change household data.
- Sign-up is **invite-only**. Visitors can request access by email from the sign-in page.
- CSV export is protected against spreadsheet formula injection.

---

## 🚀 Run it locally

Requires **Node 22** or later.

```bash
npm run dev     # opens a sample wallet stored in your browser (no database needed)
npm test        # runs the test suite
npm run build   # builds the static frontend
```

With no Supabase settings, the app opens the **sample wallet**, so you can try everything except the AI features.

### Connect your own database and AI

1. Create a Supabase project and run `db/schema.sql` in its SQL editor. Then run the other files in `db/` (receipts, goals and recurring items, needs and flags).
2. Copy `.env.example` to `.env.local` and set `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` and `HOUSEHOLD_EMAILS` (the email addresses allowed to sign up, comma separated). Put the same addresses in `db/household-registration.sql` before you run it.
3. For the AI features, set `OPENAI_API_KEY`. Optionally set `OPENAI_MODEL`.
4. Deploy to Vercel with the same environment variables.

---

## 📌 Status

Tandem is a personal project in daily use by one household. Supporting many separate households (multi-tenant data, invites and per-household categories) is the next step.

Built by **Khashayar Ghorab**.
