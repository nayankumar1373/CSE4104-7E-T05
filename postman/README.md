# postman/

| File | Purpose |
|---|---|
| `CSE4104-7E-T05_APICollection.json` | Postman collection: 94 requests in 14 folders, with tests |
| `EduNexa_Local.postman_environment.json` | Environment with `baseUrl` (default `http://localhost:4000`) |

## How to use
1. Start the API (`npm start` in `backend/`) with a seeded database.
2. In Postman: Import both files, then select the environment **EduNexa Local**.
3. Run the collection with the Collection Runner, in order. The first folders register users and save tokens and ids into variables, and later folders use them.
4. All 94 requests should pass. They cover success cases and error cases (401, 403, 404, 409, 422, 429).

The collection registers new random users on every run, so it can be run many times. Admin requests use the seeded admin account.
