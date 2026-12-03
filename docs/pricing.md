# KOIN pricing: how the numbers were worked out

_December 2026. Exchange rate used: ₦1,500 per US dollar. The official rate is about ₦1,385/$; the higher figure leaves headroom for the naira weakening, because most running costs are billed in dollars._

The aim is the **lowest prices that still pay for running KOIN properly**: hosting, the database, email, payment fees and tax. Every plan includes the whole product. Plans differ only by size.

## 1. What it costs to run KOIN each month

| Item | What it's for | Monthly cost |
| --- | --- | --- |
| Vercel Pro (1 seat) | Hosting the app, the daily jobs and uploads | $20 |
| Neon Postgres (Launch, usage-based) | The database: about 250 compute-hours at $0.106, plus ~3 GB at $0.35/GB | ~$28 |
| Resend Pro | Email: verification, invitations, reminders and notifications (50,000 a month). Gmail SMTP is fine for testing, but it is capped at ~500 a day. | $20 |
| Domain | koin… domain, renewed yearly | ~$1.50 |
| **Fixed total** | | **≈ $70 ≈ ₦105,000** |

**Each extra church** adds a little database storage, compute and email: about $0.15, or **₦250 a month**. Free churches cost about the same.

**WhatsApp is not a KOIN cost.**
- When a church connects its own WhatsApp Business number, Meta bills that church directly for each conversation.
- "Open in WhatsApp" (tap-through) mode is free for everyone.
- The WhatsApp limits on each plan are there to prevent abuse. They are not there to recover a cost.

## 2. What a payment costs

- **Paystack, local cards, transfer and USSD:** 1.5% + ₦100. The ₦100 is waived below ₦2,500, and the fee is capped at ₦2,000.
  - This is why yearly plans are good for everyone: one fee a year instead of twelve.
- **VAT at 7.5%:** prices include VAT, so the VAT share of a price is 7.5/107.5 (≈ 6.98%). If Grove Connect is below the VAT registration threshold, this becomes margin instead. Confirm with an accountant.

| Plan | Price | Paystack fee | VAT inside price | Running cost | **Kept per church** |
| --- | --- | --- | --- | --- | --- |
| Starter, monthly | ₦4,500 | ₦168 | ₦314 | ₦250 | **₦3,768** |
| Growth, monthly | ₦12,000 | ₦280 | ₦837 | ₦250 | **₦10,633** |
| Large church, monthly | ₦30,000 | ₦550 | ₦2,093 | ₦250 | **₦27,107** |
| Starter, yearly | ₦45,000 | ₦775 | ₦3,140 | ₦3,000 | **₦38,085** (₦3,174/month) |
| Growth, yearly | ₦120,000 | ₦1,900 | ₦8,372 | ₦3,000 | **₦106,728** (₦8,894/month) |
| Large church, yearly | ₦300,000 | ₦2,000 | ₦20,930 | ₦3,000 | **₦274,070** (₦22,839/month) |

## 3. Break-even

The fixed costs of ₦105,000 a month are covered by:
- **28 churches** if every church were on Starter;
- **13 churches** with a realistic mix (60% Starter, 30% Growth, 10% Large). That mix keeps about ₦8,160 per church per month.

At 100 paying churches with the same mix, KOIN keeps about **₦816,000 a month**. Allow about ₦200,000 for bigger hosting at that size. That leaves **≈ ₦616,000 a month** for support, onboarding visits, marketing and development.

**The pilot costs almost nothing.** Five pilot churches on the Large church plan for a year cost about **₦1,250 a month** in running costs, with no payment fees and no VAT.

## 4. The plans

| | Free | Starter | Growth | Large church |
| --- | --- | --- | --- | --- |
| Monthly | ₦0 | **₦4,500** | **₦12,000** | **₦30,000** |
| Yearly (2 months free) | ₦0 | ₦45,000 | ₦120,000 | ₦300,000 |
| People | 150 | 500 | 2,000 | 10,000 |
| Team members | 3 | 10 | 30 | Unlimited |
| WhatsApp messages / month | 300 | 3,000 | 15,000 | 60,000 |
| Automations | 1 | 5 | 25 | Unlimited |
| Storage | 100 MB | 1 GB | 5 GB | 20 GB |

**How this compares with Nigerian church software** (list prices from the vendors' own sites, late 2026):

| Software | Small church | Mid-size church | Large church |
| --- | --- | --- | --- |
| Eklesia | ₦5,000 (200 members) | ₦15,000 (500 members) | ₦45,000 (2,000 members) |
| ONYI | ₦9,600 | ₦18,500 | ₦75,000 |
| Echurchplus | ₦5,000 | ₦10,000 | ₦20,000 |
| **KOIN** | **₦4,500 for up to 500 people** | **₦12,000 for up to 2,000** | **₦30,000 for up to 10,000** |

KOIN also includes WhatsApp, pastoral care, discipleship pathways and automatic follow-up on every plan.

**Networks and denominations** with several branches get one negotiated price, set up by hand. Change `subscriptions.source` to `manual` and set `current_period_end`.

## 5. When to revisit

Look at prices again:
- if the naira passes ₦1,700/$;
- when Neon or Vercel change their pricing;
- once actual hosting costs at 50 or more churches are known.

To change prices, edit `src/lib/plans.ts`. The next deploy updates the plans table. Prices already paid stay as they are until each church renews.
