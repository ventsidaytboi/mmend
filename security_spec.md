# Security Specification & Dirty Dozen Tests

## Data Invariants
1. A `PlayerProfile` at `/players/{userId}` can only be read, created, updated, or deleted by the authenticated owner (`request.auth.uid == userId && data.ownerId == request.auth.uid`) with verified email (`request.auth.token.email_verified == true`).
2. No PII (`email`, `phone`, `address`) is stored in `/players/{userId}` or `/leaderboard/{userId}`.
3. `createdAt` and `ownerId` are immutable after document creation; `createdAt == request.time` on create and `updatedAt == request.time` on create/update.
4. MMR values (`mmr1v1`, `mmr2v2`, `mmr3v3`, `peakMmr`) are strictly bounded between `0` and `3000`.
5. `LeaderboardEntry` documents at `/leaderboard/{userId}` must have `isPublic == true` and only allow list queries filtering on `resource.data.isPublic == true`.
6. Unrecognized or shadow fields are rejected via `keys().hasAll(...)` and `keys().hasOnly(...)` on create and `affectedKeys().hasOnly(...)` on update.

## Dirty Dozen Payloads
1. Unauthenticated write to `/players/user1`.
2. Unverified email user writing to `/players/user1`.
3. Owner ID spoofing (`ownerId != request.auth.uid`) on create.
4. Path ID poisoning (`userId` > 128 chars or invalid characters).
5. Shadow field injection (`isAdmin: true` or `email: "leak@example.com"`).
6. Modifying immutable `ownerId` or `createdAt` on update.
7. Client-forged timestamp (`updatedAt` != `request.time`).
8. MMR overflow poisoning (`mmr2v2: 999999`).
9. Display name oversized string (> 24 chars) or empty string.
10. Invalid `loadout` map keys or oversized string fields inside `loadout`.
11. Cross-user read/write on `/players/{otherUserId}`.
12. Unscoped blanket `list` on `/players` without owner check, or `leaderboard` entry with `isPublic: false`.
13. Cross-user read/write or forged `ownerId` on `/players/{userId}/highlights/{highlightId}`, or oversized `frames` array (> 160 entries).

