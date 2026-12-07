# dsc06 Architecture

dsc06 runs as a single-instance monolith. Express serves the gallery, the admin panel, and the API. SQLite holds the catalog, and the filesystem stores originals and derivatives. This structure supports showing when files are being processed and loading the gallery in pages. A persistent queue fits the same architecture if long videos become a regular part of the archive.

## Current architecture

```mermaid
flowchart LR
    Visitor[Visitor] --> Gallery[Public gallery]
    Admin[Administrator] --> Panel[Admin panel]
    Gallery --> Express[Express]
    Panel --> Express
    Express --> DB[(SQLite)]
    Express --> Ingest[Media processing]
    Ingest --> Tools[sharp, FFprobe, and FFmpeg]
    Ingest --> DB
    Ingest --> Originals[(Originals by SHA-256)]
    Ingest --> Derivatives[(WebP and MP4 derivatives)]
    Express -->|Admin session| Originals
    Express -->|Public access| Derivatives
```

The catalog links media, albums, and essays. A photo gets up to three WebP derivatives. A video gets a poster and a browser-playable MP4. The video is remuxed when its codecs allow it. The catalog entry is created after the derivatives are ready. Docker Compose bind-mounts `data/` and `uploads/` from the host, so a future queue and its files can survive container restarts. [Express application](server/app.js) · [Catalog](server/db.js) · [Media processing](server/media.js) · [Video](server/video.js) · [Compose](compose.yaml)

## Uploads and video processing

### Current behavior

Multer writes the uploaded batch to disk. The route handles the files sequentially, hashes each file, checks the catalog for duplicates, and processes each new item. The final `201` response reports which files were saved, which were duplicates, and which failed. The admin progress bar tracks the bytes sent by the browser. It can sit at 100% from the end of the transfer until the server finishes processing and responds. [Batch intake](server/upload.js#L15) · [Upload route](server/app.js#L405) · [Admin panel](public/admin.js#L526)

```mermaid
sequenceDiagram
    participant A as Admin panel
    participant E as Express and Multer
    participant P as Media processor
    participant D as SQLite and filesystem
    A->>E: POST /api/media with the batch
    E->>D: Write temporary files
    Note over A,E: The progress bar tracks the transfer
    loop For each received file
        E->>P: Process the file
        P->>D: Look up SHA-256 and save new files
        P->>D: Add the catalog entry after generating derivatives
        P-->>E: Return the file result
    end
    E-->>A: 201 with saved files, duplicates, and errors
```

The route holds an upload slot for the lifetime of the response. If the connection closes after receipt, the slot is released while processing that already started can continue. `server.requestTimeout` governs how long the server waits to receive the request. The client still depends on the connection and any proxy while waiting for the response, and server shutdown can interrupt work in progress. [Upload concurrency](server/app.js) · [Timeouts and shutdown](server/index.js) · [Video processes](server/video.js)

### First step · show the processing phase

Keep the current POST and change the status when the XHR upload finishes. Show the percentage of bytes transferred during upload. Then display **Processing files…** with an indeterminate indicator until the server responds. On completion, show the per-file results and refresh the panel. If the connection fails after the transfer, tell the admin that the response was lost and suggest checking the media list before retrying. The browser can tell when it finished sending the bytes. The server response determines which files were saved. [Upload progress and batch results](public/admin.js)

This change makes the current behavior clear with a small UI update. To decide when to add a queue, measure the time from transfer completion to response, how long each video takes to process, and how often timeouts, reconnects, or deployments interrupt an upload.

### Second step · persist a queue for long-running work

When slow processing becomes frequent or jobs need to survive restarts, queue the whole batch, including photos in mixed batches. The proposed API uses `POST /api/upload-batches` to return `202` and a batch ID after saving the inputs, and `GET /api/upload-batches/:id` to return the batch status and per-file results. Both routes require admin authentication. A list of active batches lets admins resume tracking work after reloading the panel. The existing POST can continue serving current clients during the migration.

```mermaid
sequenceDiagram
    participant A as Admin panel
    participant E as Admin API
    participant F as Persistent filesystem
    participant D as SQLite
    participant W as Local worker
    A->>E: Upload a batch
    E->>F: Store input files
    E->>D: Record the batch and pending items
    E-->>A: 202 with the batch ID
    W->>D: Claim an item
    W->>F: Read the input and generate derivatives
    W->>D: Record the media and item result
    loop While the batch has unfinished items
        A->>E: Request the batch status
        E->>D: Read status and results
        E-->>A: Return progress and per-file results
    end
```

| Decision | Proposed behavior |
| --- | --- |
| Persistence | Store pending inputs in a dedicated directory within the media volume. Record the file, upload metadata, status, attempt count, and result in SQLite. Return `202` after writing the inputs and committing the queue transaction. |
| Concurrency | Start with one worker and one active item at a time. Claim items in a short transaction and run FFmpeg outside it. Set separate limits for simultaneous transfers and disk space used by the queue. |
| Recovery | During shutdown, stop claiming items and terminate the active media process within the deployment grace period. In the single-instance deployment, resume interrupted items once the previous worker and its media processes have stopped. A deployment with multiple workers would need expiring claims, renewal, and an ownership check before publishing. |
| Deduplication and publication | Reuse SHA-256 and the catalog's unique constraint. Generate derivatives in a temporary directory for each attempt and move completed files into their final locations. Commit the media entry and successful item status in the same SQLite transaction. |
| Failures and cleanup | Keep the input files until the result is recorded. Reconcile orphaned inputs and outputs after an interruption, since renaming files and committing a SQLite transaction are separate operations. Retry only transient failures, up to a fixed attempt limit. Treat an invalid file as a permanent failure and report when the batch's album has been deleted. |
| Admin status | Show which items are queued, processing, saved, duplicates, or failed. Base batch progress on the number of finished items. Poll only while work is active. |

## Gallery loading

### Current behavior

The gallery makes five parallel requests for media, albums, statistics, essays, and session status. It waits for all five before rendering the initial view. `GET /api/media` supports filtering by album, type, and roll, but the gallery downloads the full catalog and filters by album in the browser. Images below the fold load on demand. Each catalog entry adds to the JSON payload, and each grid item requires DOM elements. A failure in any initial request triggers the gallery-wide error state. [Browser initialization](public/app.js#L978) · [Catalog filters](server/media.js#L339)

### Pagination and loading by view

Start with cursor pagination in the **Grid** and **Light Table** views. For compatibility, return the paginated response when `limit` is supplied. `GET /api/media?album=12&limit=48` would return `{ items, nextCursor }`, and the next request would send that cursor with the same filter. Treat `48` as a starting point to measure. Requests without pagination can keep receiving an array until current clients have migrated.

Keep the `taken_at DESC, id DESC` sort order. The cursor needs both values because multiple items can share the same date. The query must explicitly handle the transition to legacy rows with `NULL` in `taken_at`, which currently sort last. Fetch one extra row to tell whether another page exists. The cursor marks a position in a changing catalog. Newly published items that sort before this position appear when the first page is refreshed. Use `EXPLAIN QUERY PLAN` on a representative database before deciding whether global and album-filtered queries need composite indexes. [Catalog sort order](server/media.js) · [Indexes and legacy data](server/db.js)

```mermaid
sequenceDiagram
    participant G as Gallery
    participant E as Express API
    participant D as SQLite
    G->>E: GET /api/media with album and limit
    E->>D: Fetch the first page in catalog order
    D-->>E: Return matching items
    E-->>G: Return items and the next cursor
    G->>G: Render the first page
    G->>E: Request more with the cursor and the same filter
    E->>D: Continue from the last position
    E-->>G: Return the next page
    G->>G: Append items to the current view
```

| View or consumer | Data needed |
| --- | --- |
| Grid and Light Table | Load the first page for the album specified in the URL, then offer **Load more**. Keep the featured item on the Light Table as more items are appended to the collage. |
| Navigation and summary | Use the global count from `/api/stats` and per-album counts from `/api/albums`. Use the number of loaded items to show how much of the catalog is visible so far. |
| Albums | Use the covers returned by `/api/albums`. For the all-media card, fetch the first item in the global catalog with a limit of 1 or include its cover in the summary response. |
| By Date | Use monthly counts that can be filtered by album, then paginate within each month. The current grouping API excludes rows with `NULL` in `taken_at`. The current view falls back to `uploaded_at`. Apply a consistent date rule to grouping, monthly queries, and counts, with an undated group when needed. |
| Essays and Notes | Load the content when the view opens. Fetch linked media using a detail endpoint such as `GET /api/media/:id`, since it may be outside the pages already loaded. If the sidebar keeps essay links, load titles and slugs independently of the essay bodies. |
| Session | Fetch session status in parallel and update access to the delete button when the response arrives. If the session request fails, keep that admin control unavailable. |
| Admin panel | The same listing supplies both recent items and the media selector used to link an essay. When migrating the panel, use paginated search that preserves the current selection. Admins should be able to find an essay's media even when it is outside the recent items. |

Reset the cursor when the album or view changes and discard late responses for the previous selection. If loading more fails, keep the items already on screen and allow a retry. After a deletion, refresh the active listing and its counts. Direct links with `?album=` and a view in the URL fragment must continue to work. [Navigation, essay links, and deletion](public/app.js) · [Admin media selector](public/admin.js) · [Grouping and statistics](server/media.js)

## Suggested rollout and acceptance criteria

1. **Processing status.** Test a mixed batch with a slow video. The UI switches from uploading to processing after the transfer and shows each file's result. Also test a connection failure after the transfer.
2. **First page of Grid and Light Table.** Test an empty archive, a direct album link, rapid album switching, items with identical or missing dates, new media arriving between pages, a failed request for more items, and deletion. Compare JSON payload size, time to initial render, and the number of initial grid elements against the current version using the same database.
3. **Other views and the admin panel.** Verify full catalog counts, the all-media cover, monthly groups with legacy records, an essay linked to media outside the loaded pages, and the ability to find and link that media from the admin panel.
4. **Persistent queue when operationally justified.** Test restart with pending items and with FFmpeg running, interruption between moving files and committing the catalog entry, duplicates within and across batches, and partial failure. Verify that the panel can recover a batch after reloading and that the catalog lists media only when its required files are available.
