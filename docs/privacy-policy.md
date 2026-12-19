# Lerche privacy policy

Updated: 19 December 2026.

## Who operates Lerche and how to contact us

Lerche is maintained by the RNGDiscordBot project maintainers. Contact us through [Lerche's support server](https://discord.gg/XMznfREnuH). Ask a maintainer for a private conversation about access, correction, deletion, or a privacy concern. Do not post private message text or personal information in public support channels. Use `/help` to find support or `/privacy` to open the privacy policy.

## Messages and speech

Lerche receives message events in channels Discord allows her to access. In listening-channel mode, she selects eligible messages in the configured channels for speech. In room mode, users explicitly submit text through the `/t` slash command. Setup, role and permission checks restrict speech use. Message Content access is needed for automatic listening-channel speech; `/t` itself does not need that access.

Selected text is cleaned for speech and sent to the configured speech provider, **ElevenLabs or Fish Audio**. This may include spoken display names, names substituted for mentions, and emotion tags. Generated audio is held in memory for playback and played to people in the voice channel. Do not submit sensitive personal information or text you do not want those listeners to hear. Lerche does not record your microphone.

When Lerche queues speech, she logs your Discord user ID, the input text and the spoken text in her database. She does not save generated audio there or in local audio files. Messages remain subject to Discord's own storage and the visibility of the channel where they were posted. Designated support-server announcements are also forwarded to servers' configured updates channels; they should contain only information intended for those recipients.

## Other information retained

Lerche uses Supabase for database storage and hosting services to run the bot. Stored records include:

- Server IDs, names, owner references, setup confirmations, channel/role settings, and voice assignments, to configure and operate the bot.
- Server token balances, usage quantities and operation/message or interaction IDs, to prevent duplicate charges and reconcile usage. These records do not contain speech text.
- Discord purchase, subscription, entitlement and redemption identifiers, relevant user/server IDs, and delivery state, to grant and reconcile paid benefits. Lerche does not collect payment-card details through the bot.
- Profile information synchronized for server owners and users who use speech, such as Discord ID, username, display name and avatar URL. Legacy user/membership records and game progress may remain from older releases. TTS no longer creates member snapshots; this release clears saved membership display names, role lists and join dates.
- Operational diagnostics, which may include server/user/resource identifiers and timestamps, to investigate service failures. Routine speech transcripts and raw speech-provider error payloads are excluded by this release.

## Use, sharing and retention

We use data to provide, secure and support Lerche, configure speech, and manage usage and purchased benefits. We do not sell message content or use it to train our own AI models. Speech providers process selected text to generate audio. Provider retention depends on the service and account configuration; contact the maintainers for details about the provider used for your request. Provider handling is also described by [ElevenLabs](https://elevenlabs.io/privacy-policy) and [Fish Audio](https://fish.audio/privacy/).

After **30 days**, Lerche clears the user ID, input text and spoken text from each speech log. You can request earlier deletion through support. To count usage, we keep the row with its timestamp, server and channel IDs, message or interaction ID and speech mode. A message ID can still link to a message on Discord if you have access to it. This cleanup applies only to the speech log. Profiles, backups and provider copies are handled separately.

Server configuration and assignments remain while needed for service, including restoration if a server reinstalls Lerche. Removing the bot alone marks the server as left; it does not erase its database records. You can request deletion through support. Profile, membership and game records can also be deleted on request. We remove data when it is no longer necessary. Records needed for an active purchase, reconciliation, security, or a legal obligation are assessed separately; we explain any necessary retention when responding to your request. Backups and provider-held copies are included in that assessment.

## Your choices and requests

Server administrators choose the listening channels and eligible users, may choose explicit `/t` room mode, and can remove Lerche's channel access or uninstall her. Users can avoid submitting speech, leave voice, or ask their administrator to remove their TTS access.

To request a copy, correction, or deletion of your information, contact support privately. We verify control of the account, and for server-wide requests, authority over the server. We do not ask for Discord passwords or account tokens. Deleting profile data can reset voice settings and legacy game progress. Deleting a profile does not cancel a Discord subscription or automatically remove billing records; those are reviewed separately. We respond promptly and explain what was removed and any justified exceptions.

Database access is restricted to the trusted service and authorized maintainers; ordinary public or signed-in Supabase clients are not granted access to bot guild records. Maintainers are responsible for securing service credentials, storage, logs and backups. Contact us through support if you suspect unauthorized access.
