# RAP RADAR API (Cloudflare Worker)

This Worker is the secure server-side layer for the GitHub Pages frontend.

## What it provides

- `GET /api/health`: reports whether Spotify and AI secrets are configured.
- `GET /api/artist-releases?artist=Jazeek`: looks up an exact Spotify artist profile and retrieves official album/single catalog entries.
- `GET /api/album?id=SPOTIFY_ALBUM_ID`: returns Spotify album metadata and tracks.
- `POST /api/chat`: sends the user's question plus a compact RAP-RADAR data context to the OpenAI API. The browser never receives the API key.

## Required secrets

Create a Spotify developer app and add these as Worker secrets (never commit them):

- `SPOTIFY_CLIENT_ID`
- `SPOTIFY_CLIENT_SECRET`
- `OPENAI_API_KEY`

Optional variables:

- `OPENAI_MODEL` (defaults to `gpt-4.1-mini`)
- `ALLOWED_ORIGIN` (set to the exact GitHub Pages origin, e.g. `https://rapradar.github.io`)

## Deploy

1. Create a Cloudflare account and open Workers & Pages.
2. Create a Worker named `rap-radar-api`.
3. Upload `src/index.js` or connect this repository and use `wrangler.toml`.
4. Add the three secrets above in Worker Settings -> Variables and Secrets. Use secret type, not plain text variables.
5. Deploy and open `/api/health` on the Worker URL.
6. Edit the repository's `config.js` and set `apiBase` to the Worker URL, then commit that change.

Do not paste API keys into the website, GitHub source files, or this chat.

## Data limits and accuracy

- Spotify returns releases for the matched artist profile. Same-name ambiguity is rejected rather than guessed.
- Spotify's Web API distinguishes `album` and `single`; it does not always expose a reliable separate EP classification. This Worker labels multi-track Spotify singles as `EP / Single` rather than claiming certainty.
- The artist-albums endpoint does not provide a complete historical "appears on" feature discography. Track-level guest credits are shown when Spotify includes them on the album track list. A complete feature-release index needs an additional verified source or curated Spotify-ID dataset.
- Kworb is not scraped by this Worker. Existing Kworb snapshots remain in the frontend and are matched only by Spotify track ID. Unmatched rows are left blank.
- Spotify API access, rate limits, and app-mode restrictions are controlled by Spotify and may change.
- GitHub Pages hosts only the static frontend; it cannot execute this Worker automatically. The Worker must be deployed separately.

## Connected deployment

The repository is connected to Cloudflare Workers with the Worker project root set to `worker`. A commit on `main` triggers the configured `npx wrangler deploy` command.
