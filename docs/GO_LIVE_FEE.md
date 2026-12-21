# Go Live fee (for developers)

Organisers pay the app owner a fee by UPI before they stream a match. Off by default.

## Who sets what
- Only an admin (`role: 'admin'`, the super admin) sets the fee: Settings > Go Live fee, or `POST /api/golive/fee`.
- Two prices, both chosen by the admin. Nothing is hard-coded; the amounts in the tests (₹20 and ₹50) are sample values only.
  - `ours`: the stream runs on the Scoring Heroes YouTube channel.
  - `own`: the organiser streams on their own YouTube or Facebook channel (usually a little more).
- The admin also sets the UPI ID that receives the money, the name shown to the payer and an optional note.

## Flow
1. Organiser (scorer) opens the scoring screen. With the fee on, the stream link box is replaced by the two choices and prices.
2. `POST /api/golive/start {key, opt}` creates (or reuses) a UPI charge of kind `golive` for that match and option.
3. The organiser pays on the normal UPI page (`?pay=` / `XV.pay`) and sends the 12-digit UTR (`POST /api/pay/submit`). A UTR works once.
4. Any admin confirms or rejects it (Settings > Go Live fee, or `POST /api/pay/decide`). A reject needs a reason, which the organiser sees.
5. Unlock is per match and per organiser:
   - `own`: the stream link box opens. `POST /api/streams` returns 402 for a non-admin until an `own` payment is confirmed.
   - `ours`: the organiser does not get a link box. The admin adds the watch link and the stream key with `POST /api/golive/attach`; the key is shown only to the organiser who paid.
6. Turning the fee off (`on: false`) makes streaming free again; the prices are kept.

## What it does not touch
- Admins never pay.
- The Watch live links (official broadcasters, official YouTube lives, free TV) and the viewer's paid viewing pass are separate. The pass is paid to the organiser; this fee is paid to the app owner.
- No payment gateway: money goes straight to the UPI ID, the app only records the UTR, and a person confirms.

## API
| Route | Who | What |
| --- | --- | --- |
| `GET /api/golive/fee` | anyone | on/off, both prices, payee, note (UPI ID only for admins) |
| `POST /api/golive/fee` | admin | `{on, ours, own (rupees), upi, payee, note}` |
| `GET /api/golive/status?key=m…` | signed in | `need`, `unlocked`, `opt`, `status` (unpaid / submitted / confirmed / rejected), key and watch link for `ours` |
| `POST /api/golive/start` | scorer, streamer, admin | `{key, opt: 'ours' or 'own'}` → `{charge, amount}` |
| `GET /api/golive/payments` | admin | all Go Live charges with UTRs, totals |
| `POST /api/golive/attach` | admin | `{id, watch, ingest}` for a confirmed `ours` payment |

Tests: `tests/golive-fee.test.mjs` (server) and `tests/golive-ui.cjs` (phone-size browser test with the real server). Both use made-up UTRs; no real payment is made.
