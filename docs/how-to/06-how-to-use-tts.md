# TTS - How To Use

To make Lerche speak in the normal TTS channel mode:

1. Join a voice channel.
2. Open any of the configured listening channels. This can be a text channel or the text chat inside a voice channel.
3. Type your message.
4. Lerche will join your voice channel if she is not already connected, then read it aloud through her current voice connection. All listening channels share that connection.

To skip a message, put `Lignore` anywhere in it. Capitalisation doesn’t matter, so `LIGNORE` and `lIgNoRe` work too.

If Lerche asks you to reword a message, she won’t read it aloud or charge your server any tokens. The same word filter applies in listening channels and with `/t`.

## Speaking from other channels

An admin can run `/toggle-t-prefix` to let you type `/t Hello everyone!` as a normal message in any server channel where Lerche can read and reply. Skip Discord’s slash command suggestion. Everyone in the text channel can see your message, and Lerche says “Hello everyone!” in your current voice channel. You still need permission to use TTS.

Your listening channels keep working as usual. In other channels, Lerche only reads messages starting with `/t` followed by a space. Run `/toggle-t-prefix` again to turn this off.

## Room mode

Admins can run `/toggle-tts-mode` to pause automatic listening and use only `/t`. By default, select Lerche’s `/t` slash command and enter your message in its `text` field. If plain-text `/t` is on, send `/t Hello everyone!` as a normal message instead. Run `/toggle-tts-mode` again to resume automatic listening.

Free and Lite servers can send up to 300 characters per message. Starter, Basic, and Plus have no Lerche per-message character limit; Discord and speech-provider limits still apply, and speech uses the server's token balance. Mentions and links are cleaned up before being spoken, so Lerche will try to say them in a more natural way.
