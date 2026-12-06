# dsc06

> A small, dark room for photographs.
>
> A public light table for a private compact — built to feel like 2007, kept alive with modern bones.

If you ever owned a small Sony compact, you remember the ritual: the lens breathing out of the body, the tiny screen warming up, the folder names on the Memory Stick, the orange date burned into the corner of every frame.

`dsc06` is a personal archive for those frames. It is an ordinary little website on the surface — a grid, a light table, a few shelves of albums — and underneath it is a quiet, careful machine that keeps every original file exactly as it arrived. It is meant to be looked at, not scrolled past. It is meant to be public, but not careless.

***

## The idea

The site opens like a directory from an older computer:

```text
~/dsc06/100MSDCF
```

Photographs and videos live side by side. A mosaic of frames is the default view, like a contact sheet spread across a dark table. Captions sit beside the photographs, not underneath them; the technical details — the `f/2.8 · 1/320s · iso 100`, the date stamp, the album, the file name — sit below like pencil notes on the back of a print.

There are no glossy cards, no rounded corners, no floating gradients. Just thin `1px` lines, a warm off white on charcoal, and a single burnt orange accent that behaves like the date stamp of a 2007 compact camera.

***

## What you can do

* **Upload photographs and videos** in the same place, with an optional title, caption, camera roll and album for the batch.
* **Keep the originals intact.** Files are stored byte for byte under their SHA256 hash. Nothing is encoded again before it is archived.
* **Browse in several moods:**
  * `[ grade ]` — a masonry contact sheet with captions beside each frame.
  * `[ mesa_de_luz ]` — the asymmetric light table with one featured frame and a notebook quote.
  * `[ albuns ]` — hand built albums, with an overview of covers and counts.
  * `[ por_data ]` — the same archive sorted into months.
  * `[ ensaios_e_notas ]` — essays and notes, each able to belong to a photograph or a video.
* **Assign a title at upload**, or let an essay give the frame its name later. The title replaces the file name in the caption; the raw `DSC00885.JPG` is still there, in the technical strip below.
* **Inspect photographs with a loupe** inside the lightbox. The lens follows the cursor, the crosshair is thin and orange, and the mouse wheel changes the magnification. It uses a larger web derivative so the grain is still there.
* **Play videos in the browser**, even when the source was an AVI or a QuickTime MOV.
* **Delete media** from the lightbox while signed in, or from the admin media list. Removing a frame also removes its derivatives, and its essay goes with it.
* **Keep the writing close to the picture.** Each essay can be attached to one frame and appears beside it, both in the archive and in the essays view.
* **Protect the admin with a second factor.** TOTP authenticator app, QR setup, and one time recovery codes.

Viewing is public. Publishing is not. Only the admin can upload, edit albums, write essays, or delete.

***

## The look

The visual language is described in [`dsc_archive_design_system.md`](./dsc_archive_design_system.md): a dark ground (`#131413`), aged paper ink (`#DFDCD2`), charcoal metadata (`#8E8D86`), and a single stamp orange (`#E06D3B`).

The typography is deliberately of two minds:

* **DotGothic16** for titles, essays and notebook phrases — the dotted matrix of a 2000s digital viewfinder.
* **IBM Plex Mono** for paths, file names, EXIF lines and navigation.

No shadows. No blur. No zoom on hover. No rounded anything. The only movement is the border turning orange when your cursor finds a frame.

***

## How it works

The archive is a small Node.js application with a vanilla frontend. There is no build step and no framework in the browser.

* **Node.js 22 and Express 5.** HTTP server, admin session, API and range requests for video.
* **SQLite.** One small database for media, albums and essays.
* **sharp.** Web derivatives for photographs and video posters.
* **ffmpeg and ffprobe.** Probing, remuxing, transcoding and poster extraction for video.
* **Rate limiting.** Per IP protection for reads, login, uploads and writes.
* **TOTP and QR.** Second factor for the admin.
* **Vanilla HTML/CSS/JS.** The archive itself: grid, light table, lightbox, loupe.

### The photograph pipeline

1. The file is streamed to a temporary directory.
2. Its SHA256 is computed. If the hash already exists, the upload is treated as a duplicate.
3. The original is moved to `uploads/originals/<sha256>.<ext>` — untouched.
4. `sharp` writes:
   * `derived/thumb/<sha256>.webp` — the small grid image
   * `derived/display/<sha256>.webp` — the lightbox image
   * `derived/zoom/<sha256>.webp` — a larger image for the loupe
5. EXIF is read and stored for the technical captions.

### The video pipeline

1. The original is stored exactly as received.
2. `ffprobe` reads duration, codecs and dimensions.
3. A poster frame is extracted and passed through the same image pipeline.
4. A web playable file is written to `uploads/derived/play/<sha256>.mp4`:
   * H.264 + AAC — remuxed without encoding again.
   * H.264 with another audio codec — video copied, audio converted to AAC.
   * Everything else — transcoded to H.264/AAC, capped at 1920px on the long edge.
5. The player uses HTTP range requests, so seeking works.

The original is the archive. The derivatives are just what the browser can comfortably show.

***

## What's inside the folders

```text
data/
  dsc06.db              # the small catalog
  session.secret        # the admin session signing key
uploads/
  originals/            # every original, named by SHA256
  tmp/                  # short lived upload scratch space
  derived/
    thumb/              # grid posters, WebP
    display/            # lightbox images, WebP
    zoom/               # loupe images, WebP
    play/               # browser playable MP4s
```

Both `data/` and `uploads/` are ignored by git. They are your archive, not the repository.

***

## Run it locally

You need Node.js 20 or newer. The video tools are bundled through ffmpeg and ffprobe, so a separate install is not required.

```bash
npm install
npm start
```

Open:

* `http://localhost:3000` — the public archive
* `http://localhost:3000/admin` — the upload and administration room

On the **first boot**, the server generates a unique admin username and password and prints them once to the console:

```text
========================================================
  PRIMEIRO ACESSO — credenciais de administrador
========================================================
  usuário : admin
  senha   : ••••••••••••••••••••
========================================================
```

Keep that password. If it disappears into the past, a new one can be made — and this also clears the second factor:

```bash
npm run admin:reset
```

For development with automatic restarts:

```bash
npm run dev
```

***

## Run it with Docker

The repository includes a `Dockerfile` and a `compose.yaml`. The container runs the application as the unprivileged `node` user, keeps `./data` and `./uploads` on the host, and waits for a health check before being considered healthy.

```bash
docker compose build
docker compose create
docker compose start
```

The containers start in the background. The archive is at `http://localhost:3000`. The first boot credentials appear in `docker compose logs`.

Useful commands:

```bash
# read the logs
docker compose logs

# stop everything, keeping the archive
docker compose down

# reset the admin password inside the container (also clears 2FA)
docker compose exec dsc06 gosu node npm run admin:reset
```

The Compose file maps port `3000`. If something else is already there, change it to `"3001:3000"`.

If you put the site behind HTTPS (nginx, Caddy, Traefik), uncomment the production block in `compose.yaml`:

```yaml
NODE_ENV: "production"
TRUST_PROXY: "1"
COOKIE_SECURE: "1"
ENABLE_HSTS: "1"
```

`TRUST_PROXY` should match the number of proxy hops so the rate limiter can see the real client address.

***

## Configuration

Most defaults are intentionally quiet. Override them with environment variables when needed.

* `PORT` (default `3000`): HTTP port.
* `HOST` (default `0.0.0.0`): Bind address.
* `DATA_DIR` (default `./data`): SQLite database and session key.
* `UPLOADS_DIR` (default `./uploads`): Originals and derivatives.
* `NODE_ENV` (default `development`): `production` enables secure cookies and HSTS.
* `TRUST_PROXY` (default `0`): Number of trusted proxy hops.
* `COOKIE_SECURE` (default auto): Force secure session cookies.
* `ENABLE_HSTS` (default auto): Send the HSTS header.
* `MAX_UPLOAD_BYTES` (default 2 GiB): Per file upload limit.
* `MAX_FILES_PER_REQUEST` (default `20`): Files per upload request.
* `MAX_CONCURRENT_UPLOADS` (default `1`): Uploads processed at once.
* `VIDEO_MAX_EDGE` (default `1920`): Long edge cap when transcoding.
* `VIDEO_CRF` (default `20`): x264 quality (lower is better and larger).
* `VIDEO_PRESET` (default `fast`): x264 speed and quality preset.
* `RATE_LIMIT_API` (default `240`): Public API requests per minute per IP.
* `RATE_LIMIT_LOGIN` (default `10`): Failed logins per 15 minutes per IP.
* `RATE_LIMIT_UPLOAD` (default `60`): Upload requests per hour per IP.
* `RATE_LIMIT_WRITE` (default `60`): Write requests per minute per IP.
* `RATE_LIMIT_MEDIA` (default `1200`): Media requests per minute per IP.
* `FFMPEG_PATH` (default bundled): Override the ffmpeg binary.
* `FFPROBE_PATH` (default bundled): Override the ffprobe binary.

***

## Supported media

**Photographs:** `.jpg`, `.jpeg`

**Video:** `.mp4`, `.m4v`, `.mov`, `.qt`, `.avi`, `.mkv`, `.webm`, `.3gp`, `.3g2`, `.mts`, `.m2ts`, `.mpg`, `.mpeg`, `.ts`, `.wmv`, `.flv`, `.ogv`

Videos that browsers cannot play natively are quietly translated to MP4. The original never leaves the archive.

***

## A plain note on security

* The gallery, thumbnails, display images, loupe images and web playable videos are public.
* Uploading, deleting, albums and essays require the admin session.
* Full resolution originals are never served to the public; they remain behind the admin session.
* Session cookies are `HttpOnly`, `SameSite=Strict`, and `Secure` in production.
* The admin can use TOTP two factor authentication; recovery codes are one time.
* Login attempts, reads, writes, media requests and uploads are rate limited by IP.
* Originals are deduplicated by SHA256, so the same frame cannot quietly multiply.
* In production, serve the site behind HTTPS. The admin password and 2FA codes have no meaning over plain HTTP.

***

## Two factor authentication

The admin can enable a TOTP second factor from the security panel in `/admin`.

1. Sign in with the admin password.
2. In the security panel, choose `[ ativar 2fa ]`.
3. Scan the QR code with an authenticator app, or use the manual key, then confirm one 6 digit code.
4. Save the recovery codes. They are shown once; each one can replace a code a single time.

On the next login, the archive asks for the password first, then a 6 digit code or a recovery code. The TOTP secret is stored encrypted in the database using the session secret, and the recovery codes are stored only as hashes.

If you lose both the authenticator and the recovery codes, `npm run admin:reset` (or the Docker equivalent) creates a new admin and clears the second factor.

The second factor guards only the admin. The public archive is unchanged.

***

## The archive keeps its own time

The dates will say `'26` now, but the photographs still say `'07 10 14`, `'11 01 05`, or whatever afternoon the shutter actually opened. The file names still begin with `DSC`. The light is still 2007: flat, a little harsh, full of ordinary afternoons.

The rest — albums, notes, titles, the slow loupe — is just a way of sitting with them a little longer.

```text
~/dsc06/100MSDCF
```
