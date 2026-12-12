# Message Content review

- ID: message-content-review
- Domain: privacy
- Status: in-progress
- Updated: 2026-12-10

## Decisions

- The user requested a code/database privacy audit and authorized a PR preparing Lerche for Discord's Message Content review. This is preparation, not a claim that Discord will approve access.
- Automatic reading of ordinary messages in configured listening channels is the intent justification. Current `/t` room mode is a real slash command and does not itself require Message Content; do not repeat the earlier prefix-command explanation.

## Current state

Privacy changes are being prepared locally to retire transcript storage and unnecessary TTS member snapshots, reduce sensitive logging, restrict database access, and expose privacy/request information. The authoritative rollout and deletion procedures are in [privacy operations](../../docs/privacy-operations.md); no production deployment or provider-account changes have been performed.

## Open decisions and future intentions

- Before submission, verify provider retention/training settings, remove or account for historical logs/backups/provider copies, publish the correct policy URL in Discord, and complete the deployment/live-validation gates in the operations guide. Code review alone cannot establish these facts.
- Profile deletion is not full billing-data erasure: purchase/entitlement identifiers and necessary accounting records require a separate necessity review. Do not promise complete erasure solely because a Discord profile row was deleted.
