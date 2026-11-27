# Partwise

PC parts store. Node + Express + MongoDB.

Run: start MongoDB, then `npm install` and `npm start`. Open http://localhost:3000.
Another port: `PORT=8000 npm start`.

Test: with the server running, `npm test` (use the same `PORT` if you changed it).

The PC Builder (`builder.html`) walks through eight steps, blocks incompatible parts and shows the build in 3D with three.js. The 3D view needs WebGL; without it the picker still works.

Accounts: Sign up and Log in store members in MongoDB (`users`), with passwords hashed using scrypt. The login cookie is signed with `SESSION_SECRET`; if it's not set, a random key is made at startup, so restarting the server logs everyone out. Returns belong to the member who filed them, and members can only edit or delete their own account.
