# TTS - Setting Up The TTS Channel

Run `/tts-install` to let Lerche create a dedicated text channel or select an existing text or voice channel.

Admins can change this with:

`/config-channel-name channel: #bot-tts`

Lerche checks that she can view the selected channel, send messages, and read its message history before saving it.

If you select a voice channel, Lerche reads messages sent in that channel's text chat. You still need to join a voice channel to hear her, and the usual TTS role and package limits apply.

Admins can use `/toggle-tts-mode` if the server would rather use the `/t` command instead of one dedicated TTS channel.
