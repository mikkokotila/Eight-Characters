# Your account

The whole chart needs an account. It is free, and needs no password: a code sent to your email
signs you in. The start page needs none: anyone can open it, choose its language and
type a birth. Without an account, a birth, or a chart's link, opens its
[first chart](Standard-First-Chart.md): its four pillars and its Day Master, with the
offer of the whole chart.

## Creating an account

Create my free account, on the first chart, opens the account window to create one.
(Sign in, at the top of the start page, opens it to sign in; "No account yet? Create a
free one" turns it to creating one.)
- Type your email address and choose the account's language, English or Chinese.
  Nothing is chosen for you.
- Wait for the check that you are a person (Cloudflare Turnstile) to finish, and send
  the code.
- The email comes in the account's language. Its code has six digits and works once,
  for ten minutes. Type it, with or without the space.

The chart you asked for then opens, in the account's language, and a welcome email
follows in it: what the account holds, and how to come back to it. It is sent once, when
the account is made; if it cannot be sent, the account is made all the same.

The window links the [Terms](https://eightchord.com/terms/) and the
[Privacy Policy](https://eightchord.com/privacy/), on eightchord.com: they cover the app,
at my.eightchord.com, too, and give the address to write to. The start page and Settings
end with them and the [Method](https://eightchord.com/method/).

Already have an account? Sign in, at the top of the start page, or "Already have an
account? Sign in" in the same window: only the address is needed. The email never says whether an address has an account to anyone but its
owner, so the window says only that a code is on its way if the address has one.

## Your language

Signing in sets the app to the account's language. The EN and 中文 switches still
change the app's language whenever you like; the account's language, which its emails
use, is set in the account window, and the app follows it.

## The account window

Signed in, Account opens it: at the top of the start page, at the end of the chart's
and the day's bars, in the saved charts' and Settings' bar, and among the commands (⌘K
or Ctrl+K):
- the address, and the plan (Free);
- the account's language;
- Saved charts and Settings, the account's two pages
  ([Settings and the saved charts](Standard-Settings.md));
- Admin, for the site's admins alone (below);
- Download my data: everything kept for the account, as `eightchord-account.json`;
- Sign out, here, or on every device; the app then starts again, empty;
- Delete account, after typing its address again. It cannot be undone.

## Admin

The site's admins, the addresses its settings name, have Admin in the account window.
It lists every account, the newest first: its address, its language, its plan and when
it joined. There:
- **Add an account**: type an address and choose its language, English or Chinese,
  as when creating one; nothing is chosen for you. The account is made, free, and its
  welcome email goes to the address at once, saying how to sign in. Its person signs in
  as anyone does. If the email cannot be sent, the page says so, and the account is
  made all the same.
- **Send the welcome again**, to any account.
- **Remove**, pressed twice: the first press asks on the button itself. The account goes
  as Delete account takes it, with its saved charts and settings, and its sessions end.
  An admin's account is not removed there.

## What is kept

The account's email address and language, when it was made and changed, and its
sessions. The IP address a code is asked from is kept with that request, for the
hourly limits on codes; a request is dropped once it is an hour old, when the next
code is asked for or the account's data is downloaded. Deleting the account leaves its
requests until then, so that the limits hold.

Charts are calculated, not stored, except those you save. A saved chart keeps its
date, time and place of birth, gender, Zi-hour convention and an optional name: your
own, if you save it and mark it as yours, and anyone else's you save, with the couples
you pair them in. Settings also keep where you are, a place and its coordinates, and
the schools you chose. Someone else's chart is their data: save it only with their
consent. You can rename, correct or remove a saved chart, end a couple, and forget
where you are at any time; all of it leaves with the account.

When you [invite a partner](Standard-Settings.md#invite-your-partner), the invitation includes your email
address. The site keeps the invitation and their address for up to seven days.
Accepting copies the two charts, including names and birth details, into their
account. Each person can then edit or remove their own copies independently.
Both accounts then mark that couple as joined, so neither is offered to invite the
other again. Your other saved charts, couples, location and settings stay private.

Accounts, with these settings, are also kept in an encrypted backup, which only the
site's owner can read. A deleted account, a removed chart or a place you remove leaves it at the
backup's next run; earlier copies stay in the backup's history until the owner clears
it.

A session lasts 30 days from signing in, and using the site in its last 15 days
extends it to 30 days again, for at most 400 days from signing in. After it ends, or
after signing out on every device from another one, the next chart asks you to sign
in again, and then opens.
