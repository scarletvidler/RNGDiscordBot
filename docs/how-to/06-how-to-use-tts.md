# TTS - How To Use

To make Lerche speak in the normal TTS channel mode:

1. Join a voice channel.
2. Open any of the configured listening channels. This can be a text channel or the text chat inside a voice channel.
3. Type your message.
4. Lerche will join your voice channel if she is not already connected, then read it aloud through her current voice connection. All listening channels share that connection.

Admins can switch to room mode with:

`/toggle-tts-mode`

In room mode, select Lerche’s `/t` slash command and enter your message in its `text` option. Lerche reads it in the voice channel you are currently in.

Example:

`/t text:Hello everyone!`

Free and Lite servers can send up to 300 characters per message. Starter, Basic, and Plus have no Lerche per-message character limit; Discord and speech-provider limits still apply, and speech uses the server's token balance. Mentions and links are cleaned up before being spoken, so Lerche will try to say them in a more natural way.
