# Fulfillment actions

Each grant/removal model has its own file under
`supabase/models/fulfillmentActions/`: `grantTokens.ts`, `removeTokens.ts`,
`grantFeatures.ts`, `removeFeatures.ts`, `grantPlan.ts`, and `removePlan.ts`.
They use the normal Supabase client and explicit service-only RPCs. Calls take
an entitlement ID; configured `CLIENT_ID` supplies the application scope and saved purchase state supplies the recipient
and settings. Database strings are never evaluated as code or module paths.

The bot validates `CLIENT_ID` at startup. Commands and guild operations do not
pass or repeatedly check application IDs; database models supply the configured
scope. Incoming SKU/entitlement records and policy responses are checked at that
boundary. Database application isolation remains enforced.

Use the [SKU configuration guide](sku-fulfillment.md) to prepare actual products.
Apply all pending migrations through the
[deployment workflow](../supabase/README.md#migration-deployment) before starting
the new bot code. Database migration success does not publish Discord products,
enable their rules, or prove live voice playback works.

## Stored configuration and results

| Table                       | Purpose                                                                       |
| --------------------------- | ----------------------------------------------------------------------------- |
| `skus`                      | Imported Discord catalog and application identity.                            |
| `sku_features`              | Editable grant/removal rules for each real SKU.                               |
| `discord_purchases`         | Recorded one-time purchases and subscriptions, distinguished by `type`.       |
| `discord_subscription_skus` | Subscription-to-SKU relationships.                                            |
| `discord_entitlements`      | Discord's purchase/access lifecycle and canonical guild or user.              |
| `purchase_deliveries`       | Saved rule snapshot, chosen destination, delivery state, and retry details.   |
| `purchase_features`         | Feature access supplied by each purchase.                                     |
| `guild_token_grants`        | Token quantities, remaining amounts, expiry, and billing-period identity.     |
| `guild_plan_state`          | Plan enrollment and the existing allowance/access retained during transition. |
| `guild_policies`            | Effective named package per application/guild and next access boundary.       |
| `topup_redemptions`         | A user-purchased consumable's immutable guild destination.                    |
| `token_usage`               | Idempotent generation reservations and settled usage.                         |
| `token_rates`               | Provider/model unit conversion and reservation estimates.                     |

Only SKU configuration is entered manually. Purchase records, deliveries,
feature grants, monthly grants, and consumption results come from bot processing.
The private schema is not exposed through the Supabase Data API; public RPCs
provide the required operations to `service_role` only.

## Monthly plans and one-month rollover

### Manually granting a subscription

The bot owner can run `/grant-subscription guild_id:<server> plan:<Lite|Starter|Basic|Plus>`
in the support server. The target must be an installed guild. Manual grants and
the SKU configuration script share the package definitions in
`supabase/subscriptionPlans.ts`; a gift does not require a Discord SKU or purchase.
Existing purchase rules retain their saved settings if those have been customized.

The command grants one UTC calendar month starting immediately, with the plan's
policy and token allowance. It records who granted it and uses the interaction ID
to prevent a repeated delivery from granting tokens twice. It does not charge a
customer, create Discord purchase records, or automatically renew.

Manual plans use the existing token ledger, usage reservations, settlement, and
expiry handling. Purchase-driven policy refreshes include the manual source, so
they do not reset the guild to Free while the gift is active. At expiry, paid
access and remaining tokens follow the existing plan rules, and the paused free
balance is restored when no paid source remains. Rollover never extends paid
access beyond the manual plan's end date.

A second active manual grant for the same application and guild is rejected.
An existing real subscription may overlap: token allowances add together, while
IAM selects the strongest active policy, matching overlapping purchases.

Apply `20261201020000_manual_plan_grants.sql` before deploying this command.
The private manual-grant table is not available to public clients; its write RPC
is service-role-only. Discord registration scope is supplemented by an explicit
owner and support-server check in the command.

### Lifetime features for existing supporters

The bot owner can run `/grant-lifetime-features guild_id:<server>` in the support
server to give an installed guild **Legacy Supporter** access. It uses the current
Plus IAM feature policy, including future changes: all integrated Plus models,
custom voices, emotion tags, no Lerche character cap, and no voting requirement.

This is a permanent feature grant, not a subscription. It creates no tokens,
monthly refills, or rollover entitlement, and does not set the active-subscription
flag. Existing token balances, purchases, and subscription allowances keep their
normal rules. Speech still requires a sufficient balance. A later subscription
expiry or cancellation cannot remove the lifetime feature grant.

The grant is stored separately in `monetization.lifetime_feature_grants`, scoped
to the application and guild, with its original granting actor and timestamp.
Repeating the command is safe and preserves that original record. There is no
automatic legacy backfill; each guild must be granted explicitly. The command
refreshes the installed guild's attached policy, so ordinary `can(guild, ...)`
checks remain unchanged.

Apply `20261202050000_lifetime_features.sql` before deploying/registering the
command. Its write RPC is service-role-only; the command also requires the bot
owner and the support server. The grant has no automatic expiry. No revocation
command is included.

### Purchased subscriptions

Configure a monthly guild subscription with `mode: "while_active"`,
`grant_action: "grant_plan"`, and `remove_action: "remove_plan"`. For Plus:

```json
{
  "policy_name": "plusGuild",
  "quantity": 100000,
  "features": ["emotion_tags", "voice_selection", "higher_voice_modules"],
  "rollover_months": 1
}
```

Lite costs USD 2 per month and uses `policy_name: "liteGuild"`, quantity 8,000, `features: ["higher_voice_modules"]`, and `rollover_months: 0`. Its IAM policy permits Flash and Fish S2.1 Pro with default voices, no emotions, and a 300-character limit.

Use that object as `grant_settings` and `{}` as `remove_settings`. Starter and
Basic use `policy_name: "starterGuild"` and `"basicGuild"` respectively,
quantities of 20,000 and 50,000. Both include `higher_voice_modules`; Basic also includes `emotion_tags` and `voice_selection`. Starter uses
`rollover_months: 0`; Basic uses `rollover_months: 1`. The combined plan handler applies tokens and feature access
in one transaction; calling two separate completion handlers for one delivery
would not provide that guarantee.

The handler reads the saved subscription's actual `current_period_start` and
`current_period_end`. Each entitlement/period is granted once, even if Discord
repeats an event or recovery retries it. Subscription updates and recovery can
process a new period even though the original entitlement was already delivered.
An entitlement without a known valid billing period cannot invent a monthly refill.

The December package migration sets the new-server free allowance to 6,000 and
updates configured named plans to the quantities above. Existing balances, usage,
manual gifts, and delivered monthly allowances are preserved. A new billing period
uses the enabled, effective SKU configuration for the same named policy; the
original purchase snapshot and previous allowance records remain unchanged.

The Basic rollover migration updates configured Basic products for future allowances;
already-issued grants and their expiry dates remain unchanged. New manual Basic gifts
also use one month of rollover through the shared subscription template.

Lite/Starter unused monthly tokens expire at that period's end. Basic/Plus unused
tokens expire one calendar month after their source period ends. Renewing does
not keep moving old tokens' expiry: tokens can roll over only once. Usage spends
the earliest-expiring tokens first. For example, tokens granted for January
1-February 1 can remain usable until March 1 on Basic or Plus; they cannot roll into March.

Runtime balance reads and spending enforce expiry as well as the daily recovery
pass. A stopped bot or delayed timer cannot make expired credit spendable.

Ordinary cancellation keeps access until the entitlement ends. Ending access
removes plan features and unused plan credit without touching independent top-ups.
Refund/deletion reverses the grant for the saved subscription's current billing
period, if that period was delivered, including tokens already spent. Earlier
periods lose only their unused tokens; historical spending is not clawed back.
If Discord has advanced the billing period before its new grant was delivered,
there is no new grant to reverse. Unused older tokens still expire on removal,
and earlier spending stays recorded. This distinction avoids treating every past
billing month as refunded when Discord does not identify historical refunded cycles.
A resulting shortfall is not erased. Upgrade and downgrade processing uses the
ended/new entitlements and confirmed billing periods.

The new allowance is the advertised monthly plan total, including the ordinary
free allowance. First enrollment preserves the unspent legacy free allowance for
restoration when paid access ends; separate top-ups and custom legacy credit are
retained. Existing stored usage is never reset to manufacture a new balance.

## Token top-ups

Configure a consumable SKU with `mode: "once"`, `grant_action: "grant_tokens"`,
`remove_action: "remove_tokens"`, and `remove_settings: {}`:

```json
{ "quantity": 10000, "redeem_to_guild": true }
```

Quantity must be a positive whole JSON number within PostgreSQL's integer range.
The explicit `redeem_to_guild` setting opts this product into guild redemption.
Other user-only purchases remain recorded without automatic fulfillment.

The buyer runs `/tokens-redeem` in the target server. The command checks the buyer
and required server permission, and the database checks the recorded buyer,
application, configured consumable SKU, and purchase eligibility. Redemption binds
the purchase to one guild; retries cannot move it to another guild or grant it
twice. Balances remain guild-only.

After tokens are durably delivered, the bot consumes the Discord entitlement so
the buyer can purchase that SKU again. A failed Discord consumption request is
retried separately; it must not repeat the token grant. Consuming an entitlement
does not remove its delivered tokens. Top-up tokens have no expiry.

Removal subtracts the original saved token quantity even if tokens were spent.
It never reads a new quantity from an edited SKU rule. Repeated removals do not
deduct again, and removing an undelivered purchase deducts nothing. Available
balance is clamped at zero while historical usage and any shortfall remain.

## Named policies and enforcement

Existing guilds start on `freeGuild`. Old purchases without an explicit
`grant_settings.policy_name`, old feature grants, and legacy flags do not unlock
the new IAM packages. Configure new plan SKUs using the launch cutoff and named
templates; changing a SKU does not rewrite an already saved delivery snapshot.

`guild_policies` stores one policy name per application/guild. The service-only
`monetization_get_guild_policy` RPC resolves lifetime feature grants to Plus;
otherwise it recomputes from valid, delivered named plans. Database triggers also
recompute after purchase changes. With overlapping
plans the highest active package wins: Plus, Basic, Starter, then Lite. Removing one
purchase leaves other valid purchases intact; with none remaining, access returns
to free unless a lifetime feature grant exists. Cancellation retains subscription
access until the paid period ends and does not remove lifetime features.

The grants live in `bot/iam/policies.ts`. Free uses Flash; Lite adds Fish S2.1 Pro;
Starter adds ElevenLabs v3. Basic adds emotion tags and custom voice selection
for server defaults and personal voices, plus one-month rollover. Plus adds
ElevenLabs v4 and Fish Drama 3 and also includes one-month rollover. Free and Lite have a 300-character limit; Starter and
above have no Lerche character cap. Module capability and token balances remain
checked independently.

Voice settings and command choices use IAM catalog keys such as
`elevenlabs:eleven_v3` and `fish:s2.1-pro` directly. Old stored model values are
not translated. Database settings/defaults/constraints need separate cleanup
before rollout; this code change does not migrate existing data. Provider requests
and rate lookups use the catalog's provider-specific `modelId`.

The resolved grants are attached to `DBGuildWithSettings.policy` when the guild
loads. Commands and playback call `can(guild, check)` directly. The shared guild
runtime refresh updates tokens and policy together, at most 60 seconds after a
read and earlier at a known entitlement or billing-period boundary. Paid commands
refresh after acknowledging the interaction and before checking permission;
speech checks refresh too. Local fulfillment also invalidates and refreshes the
loaded guild. Failed reads clear access, and old in-flight reads cannot restore
revoked permissions. Unknown policy names fail closed.

Voice commands and playback use these policies. Denied advanced models fall back
to Flash, and stored custom voices remain saved but unused without voice selection.
Emotion tags require both a guild grant and module support. Commands check their
requested actions through IAM before provider calls or writes; playback checks
access again so saved settings cannot bypass a later downgrade. Token balances,
monthly grants, and rollover are separate and unchanged by policy resolution.

## Shared Lerche Tokens and safe spending

`token_rates` stores `provider`, `model`, `unit`, `tokens_numerator`,
`tokens_denominator`, and `estimate_units_per_character`. Conversion settings are
cached for up to 60 seconds. Editing a conversion does not require changing SKU
quantities. The internal reference is 10,000 Lerche Tokens for USD 1.82 of
generation budget. Monetary payments are not recorded here.

ElevenLabs billed `character-cost` credits convert 1:1 into Lerche Tokens. Fish
`s2.1-pro` converts UTF-8 bytes at 15/182 Lerche Tokens per byte. Usage rounds up to
whole tokens. If an ElevenLabs response lacks a valid usage header, successful
generation is charged using the saved text estimate; it is never silently free.
Reservation estimates can be adjusted for provider voice/dictionary multipliers.

Before generation, the bot reserves estimated tokens using the Discord message
ID. Only a newly created reservation may start a provider request. It then settles
actual usage before playback or releases the reservation on a known provider
failure. Repeated settlement cannot charge the same message twice. Reservations
and spending use database locks, so cached guild totals cannot overwrite a
concurrent purchase or another message. An interrupted reservation whose provider
outcome is unknown is eventually settled at the estimate rather than made free.
If the provider reports a higher actual cost, that cost remains recorded even if
it leaves a shortfall; subsequent requests cannot spend an unavailable balance.

## Queueing, recovery, and failures

Entitlement recording and pending preparation commit together. The existing
keyed queue then runs the saved action for that purchase. Startup and once-daily
recovery retry unfinished deliveries, process confirmed subscription periods,
and retry Discord consumption. Local durable recovery still runs if Discord's
API is unavailable. No per-purchase timer is required.

SQL errors roll back effects and completion together. The dispatcher records a
safe failure code and bounded retry delay; raw provider/SQL errors are not stored
as delivery errors. One failure does not block unrelated purchases. Completed
delivery is not marked failed merely because a subsequent cache refresh failed.

Local tests use PGlite and mocked providers/Discord. Before enabling real rules,
test purchase, renewal, rollover expiry, refund, top-up redemption, repeated
consumption, and voice playback in the intended development guild.
