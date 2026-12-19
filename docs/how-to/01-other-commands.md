# Other Commands & Things To Know

`/help`

Shows where to find help and support for Lerche.

`/version`

Shows the current Lerche version.

`/info-token-count`

Shows an admin the server's current plan and remaining TTS token balance.

If Lerche does not respond to a TTS message, check:

- You’re using a listening channel or [the form of `/t` your server uses](06-how-to-use-tts.md).
- Your message doesn’t contain `Lignore` in any combination of uppercase and lowercase letters.
- The user has the role selected during `/tts-install`, unless access was set to Everyone.
- The user is currently in a voice channel.
- Lerche has permission to view, connect to, and speak in that voice channel.
