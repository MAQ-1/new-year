# API

Three small Vercel functions stand between the website and the spreadsheet. There is no way to list letters. Every answer is JSON with `Cache-Control: private, no-store`.

## POST /api/worlds

```json
{
  "senderName": "Asha",
  "receiverName": "Rahul",
  "message": "Happy New Year!",
  "planetSeed": "123456789",
  "drawingData": [[2048, 100, 2100, 180]],
  "planetConfig": { "portrait": true },
  "worldVersion": 1,
  "requestId": "0f8fad5b-d9cb-469f-a165-70867728950e"
}
```

- Names: 1 to 40 characters. Message: 1 to 300, line breaks kept. Emoji and Hindi are fine; characters are counted as Unicode code points.
- `drawingData`: strokes as flat `x, y` lists on a 0 to 4095 grid; at most 40 strokes and 400 points.
- `requestId` is optional. Repeating it within six hours returns the first result instead of storing the letter twice.

`201` once the sheet has confirmed the row:

```json
{ "success": true, "id": "22 letters and digits", "shareUrl": "https://example.com/w/..." }
```

## POST /api/notes

A message for the owner: `{ "senderName": "Asha", "message": "Happy New Year!", "requestId": "..." }`. Only `message` is required, with the same limits as above.

`201`: `{ "success": true }` once the sheet has confirmed the row. No ID and no link are made, and there is no way to read a message back.

## GET /api/worlds/:id

`200`: `{ "success": true, "world": { id, senderName, receiverName, message, planetSeed, drawingData, planetConfig, worldVersion } }`

Missing, disabled and malformed IDs all answer the same `404`, so nothing reveals whether a link once existed.

## Errors

`{ "success": false, "error": "..." }`

| Status | `error` | Meaning |
| --- | --- | --- |
| 400 | `invalid` | Failed the checks. `fields` may name them: `{ "message": "empty" }` |
| 403 | `origin` | Sent from another website |
| 404 | `not_found` | No such active world |
| 405 | `method` | Wrong method |
| 413 | `too_large` | Body over 32,000 bytes |
| 429 | `rate` | Too many letters; try again in ten minutes |
| 503 | `not_configured`, `unavailable` | Variables missing, the deployed script is older than the site, or Google did not answer |
