# plugin-email-spamml

A [Mailflare](https://github.com/coworkinc/mailflare) plugin that lets [spamml](https://github.com/coworkinc/spamml), a small local spam and phishing model, help the spam filter judge incoming mail. Nothing leaves your server.

List it in Mailflare's `mailflare.config.json`; the build downloads it:

```json
{ "plugins": { "email-spamml": "0.2.1" } }
```

It needs a Mailflare with plugin SDK 1.1.0 or newer (the `email:spamSignals` hook).

## Modes

- **score** (default): the model adds to the spam score.
- **observe**: mail is scored and counted. The spam score does not change.

| Model says | Points |
| --- | --- |
| Flagged | +90 |
| Probability 0.98 or more | +45 |
| Probability 0.9 or more | +25 |
| Probability 0.5 or more | +15 |
| Probability 0.02 or less | -8 |
| Anything else | 0 |

A flagged message goes to Spam on its own, account mail (password resets, codes, statements) included (at the "relaxed" spam level, only when its sender checks did not pass).

**Trusted senders** are not flagged and add no points. Both are needed:

- the mail passed DMARC, and you have not reported this sender as spam;
- the sender is on the list that comes with the model (services, banks, shops and government bodies, see `src/model/NOTICE`), or you saved them, wrote to them or marked them "Not spam", or an admin added their domain as a brand in the spam filter settings.

This needs a Mailflare that tells plugins about the sender (newer than 0.6.6). On an older one nobody is trusted, built-in list included.

Blocked senders and failed sender checks count as before. It never rejects or deletes mail.

## Learning from "Spam" and "Not spam"

Each mailbox learns from its own clicks. New mail is compared with the wording of the last 50 messages marked each way:

| New mail is | Effect |
| --- | --- |
| Much like reported spam | +45, or +60 when nearly the same. Not for a proven sender you know |
| Much like "Not spam" mail from the same domain, and passed DMARC | The model's points against it are dropped, and -8 |

This needs a Mailflare with plugin SDK 1.2.0 or newer; on an older one nothing is learned. Observe mode learns but changes no score.

What is kept per clicked message: up to 128 numbers made from pairs of words (not the words), and for each a number standing for the sender's domain. Someone who can read your database could test whether a guessed phrase was in such a message.

## See the counts and change the mode

There is no settings screen yet. As the primary admin, or with an API key with the `plugins` scope:

```bash
curl -H "Authorization: Bearer $KEY" https://your-mailflare/api/plugins/email-spamml/settings
curl -X PUT -H "Authorization: Bearer $KEY" -d '{"mode":"observe"}' https://your-mailflare/api/plugins/email-spamml/settings
```

The counts are numbers per day (total, flagged, suspicious, unsure, ordinary, phishing, and `mistaken`: flagged mail someone marked "Not spam"), with nothing about any message. In observe mode this is the only record of how often the model would have acted; mistakes are not counted there, as nothing was flagged in the mailbox. Mail arriving at the same moment can make a count slightly low.

## The model

`src/model` is a copy of a released [spamml](https://github.com/coworkinc/spamml) model (MIT; its list of trusted senders is Apache 2.0, see `LICENSE`, `LICENSE-APACHE-2.0` and `NOTICE`), so the plugin needs nothing else installed. Do not edit it. To take a newer release:

```bash
node scripts/update-model.mjs v0.3.0
```

## Size

The model adds about 2.5 MB to the server bundle (866 KB compressed). Check your Cloudflare plan's Worker size limit.

## Work on it

Clone into `extensions/plugin-email-spamml` of a Mailflare checkout. Tests run from Mailflare's folder with `npm test`.
