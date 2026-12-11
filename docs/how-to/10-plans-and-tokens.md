# Plans and tokens

New servers receive **6,000 Lerche Tokens** as a small starter allowance to try Lerche, using **ElevenLabs Flash v2.5** by default. Voice generation costs money, so the free allowance is limited. Lerche warns you when your balance reaches 100 tokens or fewer, then pauses TTS when your tokens run out.

Plans share benefits with everyone in the server. Check Lerche's Discord store for available products.

| Plan    | Monthly price | Tokens                      | Characters per message | One member’s vote unlocks the server for |
| ------- | ------------: | --------------------------- | ---------------------- | ---------------------------------------- |
| Free    |          Free | 6,000 once for a new server | 300                    | 24 hours                                 |
| Lite    |            $2 | 8,000 per billing month     | 300                    | 72 hours                                 |
| Starter |            $5 | 20,000 per billing month    | No Lerche cap          | 72 hours                                 |
| Basic   |           $10 | 50,000 per billing month    | No Lerche cap          | No vote required                         |
| Plus    |           $20 | 100,000 per billing month   | No Lerche cap          | No vote required                         |

Prices are in USD. Discord and speech-provider limits still apply, and every plan uses tokens for speech.

Free uses ElevenLabs Flash v2.5. Lite adds Fish Audio S2.1 Pro. Starter adds ElevenLabs v3. Basic adds emotion tags and custom voice selection. Plus adds ElevenLabs v4 and Fish Audio Drama 3.

Lite and Starter have no emotion tags. Free, Lite, and Starter use Lerche’s default voice for the selected model. Basic and Plus can choose custom server-default and personal voices. Basic and Plus roll unused monthly tokens into one more month; Lite and Starter tokens expire at the end of the billing period.

## Voting

On Free, Lite, and Starter, just one member needs to vote for the whole server. After voting, that member should send a TTS message or run `/t` in the server so Lerche can verify it. Everyone then has access until 24 hours (Free) or 72 hours (Lite/Starter) after that vote. The unlock survives a bot restart. Voting does not add tokens.

Billing months follow your subscription date. Administrators can check the server’s current plan and remaining tokens with `/info-token-count`.

## How Basic and Plus rollover works

While paid access continues, unused Basic and Plus tokens expire one calendar month after their billing period ends. Tokens expiring soonest are spent first.

For example, 10,000 unused January tokens can be spent alongside February's allowance. Any January tokens left at the end of February expire.

## Top-ups

With Manage Server permission, the buyer runs `/tokens-redeem` to claim all eligible token packs for that server. Tokens cannot be moved between servers. Top-up tokens do not expire.

## Cancelling or changing plans

Cancelling keeps your plan benefits until your paid access ends. After that, the plan's features and unused monthly tokens are removed. Separately purchased top-up tokens remain.

A plan refund reverses the current billing month's tokens, including spent tokens. Earlier unspent tokens expire. A top-up refund reverses its original grant. A shortfall pauses TTS.

## Legacy Supporter access

If Lerche's owner gives your server Legacy Supporter access, it permanently
unlocks the same features as Plus, including future Plus feature changes. This
includes custom voices, emotion tags, all Plus models, no Lerche character cap,
and no voting requirement.

It does not include monthly tokens or a token subscription. Speech still uses
your server's available tokens. Any separate token subscription follows its own
allowance, rollover, and expiry rules; cancelling it leaves your lifetime features
in place. This access is granted individually, not automatically to every former
subscriber.

For purchase help, use `/help`.
