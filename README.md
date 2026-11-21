# Partwise

IST 256 PC parts storefront. This is the database-backed repository at https://github.com/zarnuq/IST256, based on commit `55984b7`. The adjacent `IST256-Project` folder is an earlier project and is not the submission source.

## Run

Install Node.js and MongoDB, start MongoDB locally, then run:

```powershell
npm ci
npm start
```

Open http://localhost:3000. The server connects before it starts listening and seeds the catalog only if it is empty. Optional environment variables: `MONGO_URL` (default `mongodb://127.0.0.1:27017/partwise`) and `PORT` (default `3000`).

## Test

```powershell
npm ci
npm test
```

The browser tests use installed Google Chrome through Playwright. MongoDB must be running on localhost:27017. Every run creates a new `partwise_test_<timestamp>` database and never clears the normal `partwise` database. Test databases are retained for inspection and contain fictional data. The suite closes its browser, listener and database connection when complete.

Results, browser screenshots and a direct database export are written to `outputs/final-integration/`. The submitted workbook records the verified run; rerunning tests updates JSON and screenshots but does not automatically regenerate the workbook or PDF.

## REST endpoints

All five resources support `POST /api/<resource>`, `GET /api/<resource>`, `GET /api/<resource>/:id`, `PUT /api/<resource>/:id`, and `DELETE /api/<resource>/:id`.

| Resource | MongoDB collection |
| -------- | ------------------ |
| products | products           |
| cart     | shoppingcart       |
| shipping | shipping           |
| billing  | billing            |
| returns  | returns            |

PUT merges supplied fields into the saved record and validates the full resulting document. IDs and original dates cannot change. POST returns 201; reads, updates and deletes return 200; invalid data returns 400; missing records return 404; duplicate IDs and deletion of referenced products return 409. Errors have an `errors` array. `GET /api/health` reports database availability.

Catalog prices and descriptions are copied from MongoDB into new or replaced transaction items. Billing totals are calculated on the server in cents. A status or contact update preserves saved item prices and totals; direct total edits are rejected. Billing accepts masked card numbers only and rejects CVV fields. Approval is a classroom simulation. Product deletion checks saved transaction references before deleting.

## Scope

Products use jQuery AJAX. Checkout, billing and returns use AngularJS `$http`. The cart is edited in localStorage until Save Cart submits a database snapshot. Member signup and editing remain localStorage features from the earlier lab; they are not database-backed accounts or authentication. The existing storefront styling is retained. Bootstrap, jQuery, AngularJS and icon assets are bundled in public/vendor so the core demo does not depend on a CDN. Optional remote fonts or other external page assets may still use the network.

This is a local classroom demonstration with no access control. Use fictional records. The submitted tests cover the five database-backed resources, not multi-user authentication, payment processing or load testing.

## Submission

See `outputs/final-integration/` for the final report, completed test spreadsheet, source ZIP, browser screenshots and execution evidence. Run `npm test` to repeat the automated API, MongoDB and browser checks.
