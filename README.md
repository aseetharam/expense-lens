# Expense Lens

A privacy-first, installable web app for year-end expense analysis. Drop in your
card and bank statements (CSV or PDF); everything is parsed in your browser,
normalized into one schema, categorized, and charted so you can trace every
dollar back to the purchases behind it.

- **No bank connections, no server.** Files are read with the browser File API.
  A Content-Security-Policy in `index.html` lets the page talk only to itself,
  three pinned CDN libraries (integrity-checked), and — if you set it up —
  your own Google Apps Script.
- **No build step.** Plain HTML, CSS and ES modules. Host the folder anywhere.

## Normalized schema

Every row from every issuer becomes:

| Field | Example | Notes |
|---|---|---|
| `id` | `t_1k2j3h_1` | Hash of account + date + amount + description, plus an occurrence counter. Used for duplicate detection and sync. |
| `date` | `2025-03-14` | Transaction date (posting date only if that is all the file has). |
| `month` | `2025-03` | Grouping key for every chart. |
| `merchant` | `Kroger Lafayette` | Cleaned-up display name. |
| `description` | `KROGER #0412 LAFAYETTE IN` | Raw text from the statement. |
| `amount` | `45.67` | **Positive = money out, negative = money in**, whatever the issuer's convention was. |
| `account` | `Rewards Visa` | The label you give the file at import. |
| `category` | `Groceries` | A spending category, or a non-spending one: `Income`, `Dividends & Interest`, `Cashback & Rewards`, `Other Income`, `Reimbursable`, `Investments`, `Card Payment`, `Transfer`. |
| `flowType` | `expense` | `expense`, `refund`, `income`, `reimbursable`, `investment`, `payment`, `transfer`. Only `expense` and `refund` count toward spending. |
| `source` | `visa-2025.csv` | File the row came from. |
| `locked` | `false` | `true` once you set the category by hand, so rules never override it. |
| `updatedAt` | `1767000000000` | Timestamp used to merge with the Sheet. |

## File structure

```
index.html            page, dialogs, Content-Security-Policy
css/styles.css        all styling (light + dark)
js/config.js          categories, built-in merchant keywords, transfer/payment patterns
js/parse.js           CSV + PDF reading, column/date/amount/sign detection
js/normalize.js       unified schema, categorization, duplicate + transfer detection
js/store.js           IndexedDB (data) and localStorage (Web App URL + token)
js/sync.js            Apps Script client and merge logic
js/charts.js          Chart.js rendering
js/analyze.js         Insights calculations (cash flow, recurring charges, merchants)
js/insights.js        Insights tab rendering
js/monthly.js         Monthly tab rendering (one month at a time)
tools/normalize.mjs   command-line normalizer: statements in, rows for the Sheet out
js/app.js             UI wiring, filters, table, import preview
manifest.json, sw.js  PWA install + offline
icons/                app icons
apps-script/Code.gs   Google Sheets backend (paste into Apps Script)
sample-data/          five fictional statements in different issuer formats + one PDF
```

## Run it

Service workers and ES modules need `http(s)://`, not `file://`.

```bash
python3 -m http.server 8765 --directory ~/svn/expense-lens
```

Open <http://localhost:8765> and press **Try with sample data** to see the whole
flow, or drop your own statements anywhere on the page.

### Host on GitHub Pages

1. Create a repository (private repos need a paid plan for Pages) and push this folder.
2. Repository **Settings → Pages → Deploy from a branch → `main` / root**.
3. Open `https://<you>.github.io/<repo>/`. All paths are relative, so a sub-path works.
4. In Chrome/Edge use the **Install** button; on iOS use Share → *Add to Home Screen*.

When you change files later, bump `VERSION` in `sw.js` so installed copies pick
up the new cache.

## Using it

**Importing.** Each file gets a preview card before anything is saved: the
account name, whether it is a credit card or a bank account, which sign means
"money out" (auto-detected; change it if the sample rows look backwards), and
how many rows are already imported. For PDFs without years in the rows you can
correct the statement year.

**What is handled automatically**

- Header rows in any position, bank preambles, and files with no header at all.
- Single signed `Amount` columns in either convention, separate `Debit`/`Credit`
  columns, and unsigned amounts with a Debit/Credit indicator column.
- `MM/DD/YYYY`, `DD/MM/YYYY` (detected when a day exceeds 12), ISO dates, and
  `Jan 5, 2025`-style dates; `$1,234.56`, `(12.00)`, `12.00 CR`, `1.234,56`.
- **Card payments and transfers** are flagged in two ways: by description
  (`AUTOPAY`, `PAYMENT THANK YOU`, `CHASE CREDIT CRD`, `TRANSFER TO SAVINGS` …)
  and by pairing equal-and-opposite amounts on two different accounts within
  four days. Both legs are excluded, so paying a card from checking is never
  counted on top of the purchases themselves. The line under the charts shows
  what was excluded; click it to inspect the rows, and re-categorize any that
  were caught by mistake.
- **Duplicates**: re-uploading an overlapping statement skips rows whose
  account, date, amount and description already exist. Two genuinely identical
  purchases inside one file are both kept.

**Categories and rules.** Change any row's category from the table. The toast
that follows offers *Always do this for "KEYWORD"…*, which saves a rule, applies
it to existing matches, and uses it for every future upload. Manage rules under
**Rules**. Choosing `Transfer`, `Card Payment` or any of the income categories
(`Income`, `Dividends & Interest`, `Cashback & Rewards`, `Other Income`) removes
a row from spending.

**Investments.** Contributions to brokerage, retirement and 529 accounts are
marked `Investments` automatically and kept out of spending; the strip under the
charts shows the net amount invested (contributions minus withdrawals).

**Work reimbursements.** Mark both sides as `Reimbursable`: the expenses you paid
for (flights, hotels, meals) and the repayment from your employer. Neither side
counts as spending, and the strip under the charts shows how much you paid out
and how much has come back, so an unpaid claim is easy to spot. Deposits whose
description mentions a reimbursement or an expense report are marked
automatically; the purchases themselves you mark by hand. To change the category list or the built-in merchant keywords, edit
`js/config.js`.

**Adding statements month by month.** Upload each month's file as it arrives;
nothing needs to be a full year. The app matches a new file to an account you
already have by its name (`amex-rakuten-as-2027-01.csv` goes to "Amex Rakuten
AS"), reuses that account's type and sign convention, and skips rows it has
seen before, so overlapping downloads are safe. The import preview says which
account a file will be added to. The **Statement coverage** table at the bottom
of the Insights tab shows the rows loaded per account and month and flags a
month that is missing between two loaded ones.

**From the command line.** `tools/normalize.mjs` runs the same parser and
categorizer outside the browser and prints rows ready to paste into the
Sheet's `Transactions` tab (Node 18 or newer, no install step, CSV only):

```bash
node tools/normalize.mjs ~/Downloads/amex-rakuten-as-2027-01.csv > january.tsv
```

Open `january.tsv`, copy everything, click the first empty cell in column A of
the `Transactions` tab and paste. Then press **Sync** in the app. Useful
options: `--account "Name"`, `--kind credit|bank`, `--sign out|in`,
`--year 2027`, `--rules rules.tsv` (a copy of the `Rules` tab, so your own
rules apply), `--header` (for an empty sheet) and `--out file.tsv`. Run it with
`--help` for the full list. Pasting the same statement twice is harmless.

**Merchant names.** Statements spell one merchant many ways ("AMAZON
MKTPL*5A1A394D1", "Amazon.com*B55JX47Y1"). Names are standardized in three
steps: your own rules first, then a built-in list of well-known merchants
(`MERCHANT_ALIASES` in `js/config.js`), then a general cleanup that strips
order numbers, card masks, payment-processor prefixes and state codes. A rule
in the Rules dialog can set a merchant name, a category, or both. **Import
rules…** loads many at once from a TSV or CSV file whose first row has
`keyword`, `merchant` and `category` columns (either of the last two may be
blank), and **Update names on existing rows** recomputes the name of every row
already loaded. The command-line script accepts the same file with `--rules`.
Rules with merchant names need the current `apps-script/Code.gs` deployed to
sync them to the Sheet.

**Monthly tab.** One month at a time, with a month picker (arrows step to
the previous or next month that has data). It shows that month's spending,
income, amount kept and average per day; how each category compares with your
usual month (the average of up to six earlier months); the running total
through the month next to the month before; spending day by day; top
merchants, largest purchases and spending by account; and which recurring
charges were billed or are expected but not yet seen. The transaction table
below follows the picked month. Made for importing statements month by month.

**Insights tab.** A second view next to the Overview: income against spending
and your savings rate, where each dollar of income went, a category-by-month
grid, essentials versus discretionary spending, spending per account, top
merchants, recurring charges, the largest one-off purchases and a breakdown by
purchase size. Rows, cells and bars are clickable and filter the transaction
table. Which categories count as essentials is set by `ESSENTIALS` in
`js/config.js`.

**Drill-down.** Click a month bar, a category row, or a stacked segment; the
other charts and the table follow. The table searches merchant, description,
account, date and amount, and sorts on any column.

## Google Sheet sync (optional)

Your data stays in IndexedDB on the device. To back it up and share it between
devices, connect a Google Sheet that you own.

1. Create a new Google Sheet. Open **Extensions → Apps Script**.
2. Delete the placeholder code and paste the contents of `apps-script/Code.gs`. Save.
3. Set the token. In the editor's function dropdown choose **`generateToken`**
   and press **Run** (approve the permission prompt). Open **Execution log** and
   copy the token. It is stored as the script property `API_TOKEN`.
   Prefer your own? **Project Settings → Script properties → `API_TOKEN`**, 16+
   characters.
4. **Deploy → New deployment → Select type: Web app.**
   - *Execute as:* **Me**
   - *Who has access:* **Anyone**
   Press **Deploy**, authorize, and copy the **Web app URL** (it ends in `/exec`).
5. In Expense Lens open **Settings**, paste the URL and token, press **Save**,
   then **Test connection**. It should name your spreadsheet.
6. Press **Sync** in the header.

**What Sync does.** It pulls the Sheet, merges by `id` (the newer `updatedAt`
wins; on a tie the Sheet wins, so edits you make directly in the Sheet come
back), and pushes the merged result. Deletions are tracked in a `Deleted` tab
so they do not reappear. Settings also has **Restore this device from the Sheet**, which replaces the
local copy and leaves the Sheet alone.

**The Sheet cannot be wiped by a sync.** A push merges into the Sheet: rows
already there stay unless you removed them explicitly in the app (removing an
account in Settings, which asks you to type its name). An empty or out-of-date
browser therefore cannot clear it, and rows you paste in by hand survive. If
you deployed `Code.gs` before version 1.6, paste the new file into Apps Script
and publish it with Deploy → Manage deployments → Edit → Version: New version;
the URL and token stay the same.
The script creates four tabs: `Transactions`, `Rules`, `Deleted`, `Meta`.

**Security notes**

- "Anyone" access is what lets a browser call the script without a Google login
  redirect. Every request must still carry your token, which is sent in the
  POST body (never the URL) and compared in the script. Use a long random one.
- The URL and token are kept in this browser's `localStorage`, unencrypted, as
  requested. Anyone with access to your browser profile can read them.
- After editing `Code.gs`, publish it: **Deploy → Manage deployments → Edit →
  Version: New version**. The URL stays the same.
- To revoke access, change `API_TOKEN` or archive the deployment.

## Limits worth knowing

- **PDF parsing is best-effort.** It reads text lines that start with a date and
  end with an amount, and uses section headings ("Payments and Other Credits",
  "Purchases") for direction. Scanned/image PDFs have no text and will not work.
  Always check the preview totals against the statement; prefer CSV when your
  issuer offers it.
- Transfer pairing is a heuristic. A purchase that happens to equal a payment
  on another account in the same week, with no recognizable merchant, could be
  flagged; the excluded list makes these easy to spot.
- Zelle/Venmo-style payments to other people are treated as spending
  (`Other`) unless you add a rule.
- If you import the same statement under two different account names, the
  rows are not seen as duplicates. The preview suggests the existing name when
  it recognizes the rows.
- Amounts are shown in USD; change `CURRENCY` in `js/config.js`.
