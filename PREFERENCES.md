# Lerche development preferences

Durable preferences learned from the user's discussions and feedback while working on RNGDiscordBot / Lerche. Read and maintain this file as instructed by `AGENTS.md`.

`confirmed` entries reflect explicit user preferences or clear corrections. `tentative` entries are observations to treat as soft guidance, not established requirements. These preferences apply to Lerche unless an entry states a narrower scope.

Entry format:

`- [confirmed|tentative] Preference. Scope: relevant project or area. Source: short description of the user's statement or observed evidence. Updated: YYYY-MM-DD.`

## Communication

- [confirmed] Never link users to Lerche’s repository. Use https://www.lerche.app/privacy for the privacy policy. Scope: all public Lerche messages and links. Source: user corrected the policy link in PR #3. Updated: 2026-12-19.

- [confirmed] Keep Discord replies conversational, concise and informative. Format key details and next steps for easy scanning. Say “contact our support team” when someone needs help. Scope: Lerche’s Discord commands. Source: user requested a concise, conversational rewrite across Lerche and corrected “contact the maintainers”. Updated: 2026-12-19.

- [confirmed] Skip voice selection in `/tts-install`. Start with Lerche’s usual voice on ElevenLabs or the provider default on Fish Audio. Keep voice choices available through `/config-default-voice` and personal voice commands. Scope: server voice setup. Source: user removed the “Use default voice?” question from setup only. Updated: 2026-12-19.

- [confirmed] Keep privacy information out of `/tts-install`. The public `/privacy` reply should contain only [Read the privacy policy](https://www.lerche.app/privacy), without a preview. Scope: Discord setup and privacy commands. Source: user selected a public, link-only reply in the message review and no privacy text during setup. Updated: 2026-12-19.

- [confirmed] Explain the top-level idea first, then talk through concepts clearly with complete wording, connected reasoning, and concrete examples. Do not sacrifice understanding for brevity. Follow the top-level introduction with a visualization for any long explanation. Scope: Lerche discussions and technical explanations; see the communication guidance in AGENTS.md. Source: user found the ABAC explanation unclear and explicitly requested clearer conceptual explanations and visuals for long explanations. Updated: 2026-11-28.

- [confirmed] Keep Lerche’s server welcome and private welcome message warm, conversational and focused on getting started. Leave token limits and warnings to the existing usage notices. Scope: Discord server join messages. Source: the user found the welcome robotic and asked to leave limit warnings until tokens run low. Updated: 2026-12-14.

## Testing

- [confirmed] Keep a deliberately small test suite focused on important risks; aggressively remove redundant test files and avoid tests for trivial wrappers or implementation details. Default to no new test files and do not retain production code or test hooks solely for tests. Scope: Lerche automated tests and production design. Source: user explicitly requested a harsh test-file reduction, restrictive AGENTS.md guidance, and a sweep for code existing only for tests. Updated: 2026-11-29.

- [confirmed] Keep tests in a dedicated repository-root `tests/` folder, rather than scattered alongside production code. Scope: Lerche test layout. Source: guidance bundle supplied by the user with the request to follow SETUP.md, which explicitly requests a dedicated tests folder. Updated: 2026-11-07.

## Security

- [confirmed] Design monetization integrations with least privilege and explicit protection against malicious inputs and unauthorized access. Scope: Lerche monetization events, database models, and future consumers. Source: user requested attacker-resistant design and the least possible privilege mindset while planning Discord monetization. Updated: 2026-11-07.

## Monetization

- [confirmed] Keep bot application identity out of ordinary guild and purchase function arguments. Use configured identity at external API/database boundaries, validate startup configuration centrally, and avoid repeated application readiness or identity checks throughout commands, playback, and dispatch. Retain purchase scoping at the boundary. Scope: Lerche application-ID handling. Source: user requested a deep trace and removal of applicationId plumbing and repeated conditionals after approving simpler guild operations. Updated: 2026-11-29.

- [confirmed] Start existing guilds on the free tier when introducing named IAM package policies. Do not infer paid policies from old purchases; users have been told to cancel existing subscriptions in preparation. Explicit lifetime feature grants for selected existing supporters are a separate exception, not automatic grandfathering. Scope: the new IAM monetization integration. Source: user requested a fresh free-tier starting point, then explicitly requested the lifetime-feature command for selected older subscribers. Updated: 2026-12-02.

- [confirmed] Allow the bot owner to give a guild permanent Plus feature access independently of token subscriptions, using `/grant-lifetime-features`. The grant must not add monthly tokens or disappear when a subscription ends. Scope: manual recognition of existing supporters. Source: user requested all features forever without a token subscription, then authorized implementing the command. Updated: 2026-12-02.

- [confirmed] Use the monetization table names `skus`, `sku_features`, `discord_purchases`, `discord_subscription_skus`, `discord_entitlements`, `purchase_deliveries`, and `purchase_features`. Merge subscription and one-time purchase records in `discord_purchases`, distinguished by `type`. Scope: monetization schema and documentation. Source: user approved the clearer names, chose `sku_features`, and requested implementation and migration of the unified purchase table. Updated: 2026-11-22.

- [confirmed] Show users a shared Lerche Tokens balance and translate provider/model usage into that unit for ElevenLabs, Fish, and other providers. Use 10,000 Lerche Tokens as an internal USD 1.82 generation budget and store provider/model conversions in our own database table. Scope: planned billing and customer-facing allowances; individual conversion rates and accounting details remain to be agreed. Source: user requested a shared token layer, then explicitly approved the USD 1.82 reference and a conversion table. Updated: 2026-11-12.

- [confirmed] Model monthly allowances using ElevenLabs flat API top-up rates, targeting roughly 70% of the customer price in generation value with the remainder for running costs/conversion, price customer plans in USD and display rounded, easy-to-read Lerche Token allowances. The current three-tier prices and allowances in product memory supersede earlier five-tier drafts and fixed per-feature increments. Scope: Lerche product pricing design, not authorization to launch; do not base these estimates on an assumed ElevenLabs subscription discount. Source: user requested flat top-up costs, switched to USD and requested five tiers, then raised the allowance target to roughly 70%, approved rounded allowances, and simplified to three tiers because Pro/Premium were too expensive for a Discord bot. Updated: 2026-11-12.

- [confirmed] Package allowances are Free 6,000 once, Lite 8,000 monthly ($2), Starter 20,000, Basic 50,000 and Plus 100,000 Lerche Tokens. ElevenLabs v3 is the default on every tier. All tiers also include Flash v2.5, Lite and above include Fish S2.1 Pro, and Basic and Plus include all available models, including v4 and Drama 3. Every tier can use six server presets per available provider. Basic and Plus include emotion tags, custom server and personal voices, and one month of rollover. Lite and Starter have no rollover. Free and Lite have a 300-character cap. Starter and above have no Lerche per-message cap. Scope: Lerche subscription packaging. Source: user revised plan allowances and feature access, then requested v3 as the default with Free and Lite access and all models on Basic. Updated: 2026-12-14.

- [confirmed] Keep hard usage limits that protect running costs while exploring monthly charges for features such as emotion tags, reducing reliance on token resale markup. Scope: Lerche product and pricing design; current tier decisions are in product memory. Source: user requested a more stable monetization model that also earns revenue from users of cheaper or free voices. Updated: 2026-11-12.

- [confirmed] Record purchases and entitlements for all of the bot application's SKUs rather than requiring a manually maintained SKU allowlist. Recording should always run with the bot, without an enable flag. Scope: Discord monetization ingestion. Source: user stated all SKUs should reach the database when investigating a missing test donation, then explicitly requested removal of the recording flag. Updated: 2026-11-12.

- [confirmed] Monetization must reuse the normal Supabase client and credentials, storing records in its separate schema within the same database; do not require a dedicated PostgreSQL URL or login. Scope: monetization database access. Source: user explicitly requested removal of the separate connection requirement and related code. Updated: 2026-11-12.

- [confirmed] Keep monetization close to the project's existing event handlers and small exported database-model functions; avoid unnecessary service, adapter, and validation layers. Retain the shared keyedQueue and recovery at startup plus once daily. Scope: monetization structure and recovery schedule. Source: user called the implementation overly complex and requested alignment with existing project/database patterns while explicitly retaining queueing and daily recovery. Updated: 2026-11-12.

- [confirmed] Configure each SKU's purchase grant and removal actions in the database so mappings and settings can change without a deployment. Scope: purchase fulfillment. Source: user selected database configuration when planning SKU actions. Updated: 2026-11-15.

- [confirmed] Keep purchase grant and removal functions in a dedicated folder, with each function in its own file. Scope: token, feature, and plan fulfillment actions. Source: user explicitly requested separate files while authorizing monthly plans and one-month rollover. Updated: 2026-11-23.

- [confirmed] Keep token balances and delivered benefits guild-only. Subscription delivery uses the entitlement's guild; user-purchased consumable top-ups may be securely redeemed into a guild, without introducing personal balances. Token top-up removal subtracts the original grant even when remaining allowance falls below recorded usage. Scope: purchase fulfillment. Source: user selected guild balances and full reversal, then authorized the outlined monthly-plan and top-up implementation, including the required purchase-to-guild association. Updated: 2026-11-23.

- [confirmed] Attach the resolved policy directly to DBGuildWithSettings on loading and changes. Commands and playback should read can(guild, check) directly; use the existing shared guild refresh for expiry, without a separate IAM guild cache, PlanAccess wrapper, or derived permission flags. Scope: guild feature access; supersedes the earlier featureCheck and separate policy-cache designs. Source: user rejected guildPolicy/planAccess indirection and approved attaching the policy to the loaded guild object. Updated: 2026-11-29.

- [confirmed] Voting is optional on every plan. Each verified Top.gg vote can give one server 200 shared Lerche Tokens, up to 3,000 bonus tokens per server per calendar month (15 votes). Scope: TTS access and vote rewards. Source: user chose a 3,000-token cap and later doubled the reward per vote to 200. Updated: 2026-12-19.

- [confirmed] Remind servers about `/vote` every 1,000 tokens used and say how many shared tokens a vote earns using the current reward amount. Keep reminders on even when playback confirmations are disabled, with no server opt-out. Scope: TTS voting reminders. Source: user asked for a friendly thank-you and an explicit top-up amount at every milestone. Updated: 2026-12-20.

## Marketing

- [confirmed] Match Lerche's established website branding for promotional graphics, keep wording short and simple, and show each plan's included benefits directly. Scope: Lerche marketing and pricing imagery. Source: user rejected the off-brand initial pricing image and requested alignment with https://www.lerche.app plus concise, explicit benefits. Updated: 2026-11-12.

## Formatting

- [confirmed] Keep voice generation HTTP-only; do not integrate WebSocket-only models. Scope: Lerche provider integrations. Source: user explicitly chose to keep HTTP-only support and add ElevenLabs v4 when asked about Turbo and Conversational models. Updated: 2026-12-01.

- [confirmed] Lerche's Discord presence should always display her current running version. Automatically advance the version for each commit, while allowing manual larger version changes. Scope: bot version reporting and release workflow. Source: user explicitly chose automatic per-commit versions with manual bigger number changes. Updated: 2026-11-29.

- [confirmed] Use IAM module IDs directly throughout the new voice system; do not add compatibility mappings for previous model values. Database cleanup will be handled separately. Scope: IAM voice-model transition. Source: user explicitly rejected backward compatibility as bloat and deferred database cleanup. Updated: 2026-11-29.

- [confirmed] Use the IAM voice-module catalog as the single source for model metadata and capabilities; do not maintain a duplicate TTS_MODELS catalog in defaults.ts. Scope: model names, providers, provider IDs, integration status, and capabilities. Source: user explicitly requested replacing the duplicated defaults catalog with IAM objects. Updated: 2026-11-29.

- [confirmed] Prefix IAM type names with `IAM_`, using names such as `IAM_Guild` and `IAM_Voice_Modules`. Scope: IAM TypeScript types and interfaces. Source: user explicitly requested prefixed IAM types. Updated: 2026-11-29.

- [confirmed] Keep IAM permission helpers simple, using inferred types where possible and avoiding overloads or extra type declarations that obscure short functions. Scope: bot/iam permission API. Source: user repeatedly requested clean can()/allow() functions and explicitly asked to simplify permissions.ts because of TypeScript bloat. Updated: 2026-11-29.

- [confirmed] Match new TypeScript to the project's older committed `.ts` files, favoring familiar structure and straightforward, readable control flow that the user can quickly follow. Scope: Lerche code review and implementation. Source: user requested revision of pending/staged code against their older commits rather than introducing a different style. Updated: 2026-11-22.

- [confirmed] Every file in `docs/how-to/` must have a numbered filename and be written for end users; keep internal implementation, database, and deployment instructions elsewhere. Scope: how-to documentation. Source: user explicitly requested numbered, exclusively user-facing guides and a reader-focused ban explanation. Updated: 2026-11-22.

- [confirmed] Run created or edited files through Prettier before handoff, matching the repository configuration and Cursor's Prettier settings so saving does not reformat them. Use the installed formatter rather than approximating its layout; respect supported file types and ignore rules. Scope: Lerche file changes. Source: user corrected formatting differences on save and requested alignment with their Prettier. Updated: 2026-11-07.

## Project memory

- [confirmed] Keep memory selective and concise: important decisions and reasons, major milestones, and explicit future intentions or unresolved blockers only. Do not log every message, routine action, test run, or implementation detail. Scope: Lerche topic memory and keeper updates. Source: user corrected excessive memory logging and asked for only important events and decisions. Updated: 2026-11-07.

## Guild data lifecycle

- [confirmed] Delete chat logs and TTS settings when their parent guild is explicitly deleted, using cascading foreign keys to match the uninstall command. Scope: guild database deletion; ordinary guild leave events retain records. Source: user selected cascading deletion when restoring guild relationships. Updated: 2026-11-07.

- [confirmed] Keep TTS chat-log rows for usage counts. Run cleanup once daily to clear the user ID and both original and spoken text on rows aged 30 days or more while retaining the other fields. Scope: guild_chat_logs. Source: user revised PR #3 retention requirements. Updated: 2026-12-19.

Add further preferences under concise topic headings as they are learned. Do not populate this file with assumptions just to fill sections.
