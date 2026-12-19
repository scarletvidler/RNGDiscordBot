# Message Content review and privacy operations

This is maintainer guidance. The PR prepares code and a policy; it does not deploy, apply remote migrations, change provider accounts, publish website content, or submit a Discord review. Approval is Discord's decision.

## Rollout gates before submission

1. Review the policy with the actual operator and confirm the support invite works, a maintainer accepts private privacy requests, and the described processes are staffed. Use [Lerche’s privacy page](https://www.lerche.app/privacy) in the Developer Portal and in `bot/commands/privacy.ts`. Verify the website matches the deployed behavior. Keep repository links out of user-facing messages. Do not advertise this release's claims while an older release is serving users.
2. Verify **both** ElevenLabs and Fish Audio account/contract settings: speech text and generated audio retention, history deletion, no model training on Discord message content, service-provider terms, and any regional processing requirements. Record the evidence privately. API inference alone is not proof that training is disabled. Disable any provider that cannot meet these requirements. Do not claim zero retention unless the actual account supports and enables it.
3. Verify encryption at rest, credential access, database RLS and grants, and authorized maintainer access in the target Supabase project. The migration intentionally removes all public/ordinary authenticated access to guild configuration, assignments, user and game records; any web client that relied on broad reads must use a properly authorized backend. Never expose the service key to a browser.
4. Stop older processes and apply `20261219010000_message_content_privacy.sql` and `20261219010100_schedule_chat_log_cleanup.sql` as the same database administrator with Supabase Cron available. **The first migration immediately clears user IDs and both text fields on chat logs aged 30 days or more. It also clears membership display names, roles and join dates.** Chat rows, membership keys, game progress, settings, voices, accounting and purchases remain. The second migration schedules cleanup once a day at midnight UTC (verify the database cron timezone is UTC), independent of bot uptime. Verify both before resuming service.
5. Deploy the code and register `/privacy` in the intended environment. Run a development-guild check: ordinary listening-channel TTS, explicit `/t`, role/channel restrictions, failed provider request, setup without privacy text, and `/privacy` in a banned guild. Test with a second account. Check that no transcript or provider payload reaches console logs and that each queued message creates a single `guild_chat_logs` row. This requires separately authorized live/provider actions.
6. Purge historical transcripts from application/container/cloud logs, SQL dumps made by `supabase/backup.sh`, copied exports, provider histories, and any other retained backups where possible. Where an immutable backup cannot immediately be erased, restrict access, document its expiry, and reapply purges/deletions before any restored database serves traffic. Establish and enforce explicit log/backup retention in hosting; it is not configured by this PR. Keep a private deletion record without copying message bodies.
7. Review old profile/membership records and records for departed servers: retain only what still supports service or a specific justified obligation; delete the rest. Repeat this necessity review monthly and after privacy requests. Ordinary guild leave intentionally retains configuration; do not claim uninstall alone erases everything.

Do not submit until these gates have evidence. Nothing in this PR establishes the current production/provider state.

## Verify cleanup

Check the job after deployment and after restores. Investigate a missing job, failures, or a last success older than 25 hours. If necessary, run `select private.redact_expired_chat_logs();` as the migration owner and repair scheduling. Verify the overdue count returns to zero after a sweep. The query counts logs due at the most recent midnight UTC. Allow the scheduled job to finish before checking.

```sql
select j.active, j.schedule, r.status, r.end_time
from cron.job j left join cron.job_run_details r using (jobid)
where j.jobname = 'lerche-redact-chat-logs'
order by r.runid desc limit 5;

select count(*) from public.guild_chat_logs
where created_at <= date_trunc('day', now(), 'UTC') - interval '720 hours'
  and (user_id is not null or raw_message is not null or spoken_message is not null);
```

The manual backup script excludes chat logs. Review managed backups separately. Document why each field is needed and remove it sooner when no longer needed or when required by a valid request. Thirty days is Lerche's retention schedule. Retained message IDs can still identify messages and must be considered during deletion requests.

## Handling a user request

- Accept requests privately through the support route in `/help` and the policy linked by `/privacy`, including from people who cannot currently use the bot. Verify the requester controls the Discord account; verify server-owner/admin authority for server-wide data. Never request credentials. Record scope and respond promptly.
- Pause affected processing and stop/clear affected voice queues before deletion; allow pending generation/accounting operations to finish safely. Avoid deleting a profile while old processes can recreate it. Identify affected servers and inspect the record categories below without exporting unnecessary personal data.
- For a verified **user profile** request, a trusted operator can execute the parameterized service-only RPC `privacy_delete_user_profile({ subject: verifiedDiscordUserId })`. It validates the ID, clears the user ID and both text fields on linked chat rows immediately, and deletes user-owned voice assignments and the Discord profile in one transaction. Existing FKs remove membership/game records and null guild-owner/profile links. This is deliberately **not a full billing-data erasure function**. Never expose it as an unauthenticated endpoint or call it with a caller-supplied identity without verification.
- After deletion, clear each affected `client.installedGuilds[].users` cached entry (or restart the affected bot instances), and clear relevant Discord/application caches when necessary. Confirm new speech uses the default/role assignment rather than a deleted personal assignment. Continued use may create fresh operational records; explain this to the requester.
- Check `public.votes` by `user_id` for verified deletion requests. Remove matching reporting rows separately from the profile RPC. Review the underlying `monetization.guild_token_grants.vote_user_id` separately for reward accounting and duplicate prevention. Deleting a reporting row does not change balances.
- Separately inspect `monetization.discord_purchases` (`purchaser_discord_id`, `beneficiary_discord_id`, `discord_user_id`), `discord_entitlements` (`beneficiary_discord_id`), `topup_redemptions` (`buyer_id`), related delivery/grant records, and token operation IDs. Removing `discord_users` does **not** erase these identifiers. Keep only what is currently necessary for active benefits, duplicate-charge protection or an applicable legal obligation, explain specific exceptions, and remove unnecessary records in dependency order. Stop reconciliation from recreating deleted historical records before removing them. Do not null required purchase identities, reset balances, or destroy active entitlements to make a deletion appear complete.
- For a verified **server** request, use the existing support-server uninstall flow for an installed server. If already removed, use the trusted database guild-delete helper after verifying authority. Cascades remove guild settings, chat/member/game and voice records, but monetization records without guild FKs require separate review. Owner profiles can be shared across guilds; do not erase another server's necessary data blindly.
- Include provider histories, logs, exports and backups in the request. Retain minimal evidence of the verified request so deletions can be reapplied after restores. If hosting/provider constraints prevent complete deletion, record the exact limitation and resolution deadline and tell the requester; do not mark it complete prematurely.

## Review explanation and demonstration

Lerche reads ordinary conversation from explicitly configured listening channels into voice, for users allowed by the server's access role. Requiring a slash command for every message changes this automatic conversational experience. The separate `/t` room mode already uses an interaction and does not itself justify Message Content. Apply only for Message Content, not Guild Members or Presence.

Demonstrate setup and the separate `/privacy` command, an eligible user joining voice and typing a normal listening-channel message, the resulting audio, and the role/channel restrictions. Explain speech provider processing, the 30-day retention of user IDs and text in chat logs, and the identifiers retained for usage counts. Disclose provider settings, legacy cleanup, retained metadata, request handling and security accurately after rollout verification.

Sources checked 10 December 2026: [Discord review guide](https://docs.discord.com/developers/gateway/getting-started-with-privileged-intent-review), [Developer Terms, privacy/security](https://support-dev.discord.com/hc/en-us/articles/8562894815383-Discord-Developer-Terms-of-Service), and [Developer Policy](https://support-dev.discord.com/hc/en-us/articles/8563934450327-Discord-Developer-Policy). The policy prohibits training on API message content without Discord's express permission. Local tests cannot establish provider-account settings or guarantee approval.
