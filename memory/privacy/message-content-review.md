# Message Content review

- ID: message-content-review
- Domain: privacy
- Status: in-progress
- Updated: 2026-12-19

## Decisions

- The user requested a code/database privacy audit and authorized a PR preparing Lerche for Discord's Message Content review. This is preparation, not a claim that Discord will approve access.
- Automatic reading of ordinary messages in configured listening channels is the intent justification. Current `/t` room mode is a real slash command and does not itself require Message Content; do not repeat the earlier prefix-command explanation.
- On 2026-12-19 the user revised [PR #3](https://github.com/scarletvidler/RNGDiscordBot/pull/3) to keep TTS usage counts. Preserve database writes. Once daily, clear the user ID and both message fields on rows at least 30 days old. Remaining identifiers can still link to Discord messages.

## Current state

PR #3 merged into staging. See [privacy operations](../../docs/privacy-operations.md) for rollout and deletion procedures. Live cleanup remains unverified.

## Open decisions and future intentions

- Before submission, verify provider retention/training settings, remove or account for historical logs/backups/provider copies, publish the correct policy URL in Discord, and complete the deployment/live-validation gates in the operations guide. Code review alone cannot establish these facts.
- Profile deletion is not full billing-data erasure: purchase/entitlement identifiers and necessary accounting records require a separate necessity review. Do not promise complete erasure solely because a Discord profile row was deleted.
