# Change 8b: audio links and podcasts (issue #27)

Approved by Federico on 31-12-2026. Third part of change 8, after the folder (8a-1, 8a-2). Instagram Reposts, upload
keys, the classification card and `materiales.destino` are 8c.

## What Coni gets

She pastes a link in «Subir material». Before spending anything the screen says what it is and what it may cost. After
«Subir» it goes the way of an uploaded audio: transcription with voices, ideas, «Escuchar». Her link stays as origin.

| Link | What happens |
|---|---|
| Apple Podcasts episode | The episode and its public audio are found. |
| Spotify episode | The same episode is searched in Apple's directory; she picks it before spending. |
| Direct audio or video, public Google Drive file | Downloaded, up to 2 GB. |
| A page | Read as text, as today. |
| Only in Spotify, private, not downloadable | Plain words, and: upload the file or paste the text. |
| A whole podcast | She is asked for the link of one episode. |

## Facts checked on 31-12-2026

- `itunes.apple.com/lookup?id=<podcast>&entity=podcastEpisode&limit=200` gives the newest 200 episodes with
  `episodeGuid`, `episodeUrl`, `trackTimeMillis`, and the podcast's `feedUrl`. No key.
- An older episode is not there, nor by its own id (0 results). Its Apple page carries the name (`og:title`) and the RSS
  feed has all of them (334 in the one tried) with `guid`, date, duration and `enclosure`.
- Searching episodes by free text returns other podcasts. So Spotify goes: show name, then the podcast, then its feed.
- Spotify's page gives the name (`og:title`), the show (`og:description`, «Show · Episode»), `music:duration` and
  `music:release_date`. One episode of two answered 403. Whether it answers Vercel is **not** checked.

## Decisions

1. **The row is an `audio` or a `video` with `origen_url` and `audio_url`**, and no `archivo_clave` until the task has
   downloaded it. Nothing after the download knows it came from a link.
2. **The browser sends which episode, never an address to download.** The server looks it up again when creating the row.
3. **One key per episode:** `podcast:<Apple podcast id>:<guid>`, so Apple and Spotify links of one episode are the same
   material. A direct link keeps its normalized address. Pages of episodes read as text before 8b keep their old key
   and are not matched: they are another thing (the text of the page).
4. **Downloaded bytes get a SHA-256.** If another material has it, the run ends before paying and says so; «Subir igual»
   goes past it.
5. **SSRF.** Downloads use `node:http(s)` with the address checked inside the connection's own `lookup`, which closes
   the DNS rebinding race `red-segura.ts` accepts for text. Each redirect is validated. The file is recognised by its
   first bytes, and ffmpeg may only use plain media formats: a playlist could make it open other files or addresses.
6. **Spotify is always confirmed by her**, even with one candidate. Apple is exact and needs no confirmation.
7. **Cost** is the folder's estimate (`estimarLote`) with the duration of the feed. A direct link has only its size, so
   its range is wide and the screen says why. The duration is known after the download.
8. **A link whose answer is a page** stays a page. A failure while looking at an ordinary link does not block it: the
   task reads it and explains, as today.
9. An episode with no title typed takes the episode's name. Podcast, date and duration are kept in `podcast` (jsonb).

## Not in 8b

Advertising inside episodes: measured in the staging test. Measuring the duration of a direct link before download.
Feeds with a password. Other podcast apps: their pages are read as text.

## How it is checked

Unit: link kinds, feed, matching, first bytes, form. Local server: redirects, size cap, private addresses, cut
download. Integration: create, repeat across Apple and Spotify, download once, repeat by content, retry. E2E phone and
desktop with a fake directory. Staging, with Federico's OK for the cost: Apple, Spotify, Drive, direct link, old episode.
