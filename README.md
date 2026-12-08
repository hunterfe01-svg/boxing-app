# Corner: boxing training

An installable web app (works offline, adds to your Android home screen) for:

- **Round timer** with bells, 10-second warning, rest countdown, and screen kept awake.
- **Session log**: date, start time, length, where (home gym, gym, coach), drills with optional rounds and minutes, effort (1 to 10), notes.
- **History** with edit and delete.
- **Progress**: weekly sessions and time, week and day streaks, rounds, minutes per week chart, time by drill, where you train.
- **Spotify sync** (♫ button): plays your workout playlist when rounds start, turns it down or pauses it during rest, and pauses at the end. Uses Spotify Connect, so the Spotify app plays the music. Needs Spotify Premium and your own Spotify developer app (Client ID pasted in the Music screen, redirect URI = the site address).
- **Backup**: download and restore a backup file.

Plain HTML, CSS and JavaScript, no build step. Netlify publishes the repository root.
Data is stored on the device for now; account sync is the next step.
