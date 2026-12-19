# TTS - Choosing Listening Channels

Run `/tts-install` to let Lerche create a text channel or select several existing text and voice channels. For example, she can listen to both `#tts-chat` and the text chat inside your General voice channel.

When using existing channels in `/tts-install`, choose all the channels you want and press **Confirm channels**. If Lerche can't access one, grant the missing permission or remove that channel, then press **Confirm channels** again. Nothing is saved until you confirm the full setup.

Admins can change this with:

`/config-channel-name`

The channel picker shows the current selections. Select all channels you want Lerche to listen to, keeping the existing selections you still want and deselecting any you want to remove. You can choose up to 25 channels. Submitting saves the list and enables channel mode.

Lerche checks that she can view every selected channel, send messages, and read message history before saving the list. If any channel is inaccessible, nothing changes.

If you select a voice channel, Lerche reads messages sent in that channel's text chat. You still need to join a voice channel to use TTS, and the usual TTS role and package limits apply. All listening channels share Lerche's existing voice connection and playback queue; selecting a voice channel's chat does not make her move there.

Admins can use `/toggle-t-prefix` to [allow plain `/t hello` messages](06-how-to-use-tts.md) in other channels while keeping automatic listening here. Use `/toggle-tts-mode` to switch to `/t` only. Lerche keeps the listening-channel list for when you switch back.
