# Background jobs

KOIN does some work in the background:

- scheduled and broadcast messages;
- delayed automation steps;
- notification emails;
- overdue checks;
- escalating late follow-ups to the follow-up leaders;
- renewals;
- church deletion.

## Two endpoints

Both endpoints need the header `Authorization: Bearer <CRON_SECRET>`. Requests without the secret get **401**.

| Endpoint | What it does | How often |
|---|---|---|
| `/api/cron` | Everything below, plus overdue follow-up alerts, birthdays, daily automation triggers (birthdays and stalled discipleship), plan renewals and reminders, church deletion and the clean-up of old rows | **Once a day.** Vercel Cron already calls it at 06:00 UTC (`vercel.json`). Don't call it more often: renewals and reminders are daily work. |
| `/api/cron/jobs` | Delivers whatever is due (scheduled messages, broadcasts, delayed automation steps, notification emails), recovers interrupted jobs and escalates late follow-ups. No billing, no deletion. | **Every 5 minutes** is a good choice. It is safe to call as often as every minute. |

KOIN also processes a few jobs straight after people use the app. If nobody is using the app and only the daily cron is running, a message scheduled for 18:00 waits until 06:00 the next day. That is why `/api/cron/jobs` needs a frequent schedule.

## Setting up the frequent schedule

Vercel's Hobby plan only allows daily crons. Choose one of these:

- **Vercel Pro.** Add a second entry to `vercel.json`:

  ```json
  { "path": "/api/cron/jobs", "schedule": "*/5 * * * *" }
  ```

- **A free external scheduler**, for example cron-job.org:
  1. Create a job for `https://<your site>/api/cron/jobs`, every 5 minutes, method GET.
  2. Add a request header named `Authorization`, with the value `Bearer ` followed by the same `CRON_SECRET` that is set in Vercel.

  Keep the secret in the scheduler's settings only. Never put it in the URL.

## Safety

- **Messages are sent at most once.** Each message is marked "delivery started" before it is handed to WhatsApp or email. If a worker stops mid-send, KOIN marks the message failed and explains why, rather than risk sending it twice. Someone can then retry it from Messages.
- **Interrupted jobs.** A job still "running" after 10 minutes goes back in the queue. After 3 attempts it is marked failed.
- **No duplicate automation steps.** A delayed automation step has a `dedupeKey`, so the same step for the same person is only queued once.
- **Consent is checked when each message is sent,** not only when it is queued. If someone replies STOP after a broadcast is queued, their message is not sent.
- **Clean-up**, which runs once a day, deletes:
  - rate-limit rows older than 1 day;
  - finished jobs older than 30 days;
  - failed jobs older than 90 days;
  - sessions and sign-in links that expired more than 7 days ago;
  - read notifications older than 180 days.

  It never deletes church records.

## Required in production

`WHATSAPP_APP_SECRET` is required in production: without it, the WhatsApp webhook refuses every call. You'll find it in the Meta app, under App settings → Basic → App secret. Without the webhook, KOIN doesn't receive delivery receipts, replies or STOP messages.
