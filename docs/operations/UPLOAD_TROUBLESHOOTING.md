# Upload troubleshooting (photos, videos, chat files, documents)

Run first: `cd backend && node scripts/uploadDiagnostics.js --site https://<your-site>`
(it prints PASS / WARN / FAIL for Cloudinary, signing, the CSP actually served, and ClamAV).

## How uploads work
- Product photos and videos go from the browser straight to `https://api.cloudinary.com/v1_1/<cloud>/<image|video>/upload`
  (signed by `POST /products/:id/media/sign`, verified by `POST /products/:id/media`).
- Chat attachments, profile and store images, KYC, dispute and delivery documents go to the API as multipart
  and pass multer, the content-signature check and (if `CLAMAV_HOST` is set) a ClamAV scan.

## Automatic fallback (server relay)
If the browser cannot reach Cloudinary (CSP not applied, ad-blocker, firewall, dropped connection, signer 5xx/503), the product
photo/video is sent again through the API instead: `POST /products/:id/media/upload` (multipart: `kind`, `file`, optional `edits`).
The server stores it on Cloudinary with its own credentials and records it exactly like a direct upload. Files that are too large,
of the wrong type, or over the per-product cap are NOT relayed (they would fail the same way). Fixing the live CSP (below) is still
recommended, because direct uploads are faster and use no server memory.

## Checklist when uploads fail
1. **Live CSP.** Render Static Sites do NOT read `frontend/public/_headers`. In the browser Network tab open the HTML document and read
   `Content-Security-Policy`. `connect-src` must contain `https://api.cloudinary.com`. If not, paste the policy from
   `docs/FRONTEND_CSP.md` (or let `render.yaml` apply it) into Render > Static Site > Settings > Headers and redeploy.
   Symptom if missing: the upload fails at once with "blocked by the site's security settings" (the app detects the CSP violation).
2. **Cloudinary env** on the API: `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`.
   Missing => `POST /products/:id/media/sign` answers 503 `DIRECT_UPLOAD_UNAVAILABLE`; sellers see "upload temporarily unavailable".
3. **ClamAV.** No `CLAMAV_HOST` => no scan (uploads still work). `CLAMAV_HOST` set but unreachable => uploads are rejected with a
   502 after at most `CLAMAV_TIMEOUT_MS` (default 20 s). Fix or unset the host. A daemon that was down at boot recovers on its own now.
4. **Limits** (`backend/src/config/mediaLimits.js`, mirrored in `frontend/src/utils/mediaLimits.js`): image 5 MB, video 50 MB, 60 s.
5. **Phone voice notes.** Chrome/Android records `audio/webm`, Safari/iOS `audio/mp4`; the audio route accepts both.

## Error messages the seller sees (en / sw)
`upload.err.network | timeout | blocked | tooLarge | badType | unavailable | signature | server`.
Failed files stay in the list with a **Retry** button; files that already uploaded are kept.

## API error shape
Errors now include a machine `code` next to `message`, e.g. `{ "success": false, "message": "...", "code": "UPLOAD_TOO_LARGE" }`.
Multer problems map to 413 `UPLOAD_TOO_LARGE`, 415 `UPLOAD_BAD_TYPE`, 400 `UPLOAD_TOO_MANY` / `UPLOAD_BAD_FIELD`.
