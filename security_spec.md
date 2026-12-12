# Zin Home — Security Specification & Invariants

## 1. Data Invariants
1. All landlord records (`/users/{userId}` and subcollections `buildings`, `rooms`, `expenses`, `residences`, `assets`) are strictly isolated to the verified authenticated owner (`request.auth.uid == userId && request.auth.token.email_verified == true`).
2. Every child record (`rooms`, `expenses`, `residences`, `assets`) MUST reference an existing parent `buildingId` inside `/users/{userId}/buildings/{buildingId}` (verified via `existsAfter` / `exists` so both single writes and atomic seed batches maintain referential integrity).
3. `residences` records must also reference an existing `roomId` inside `/users/{userId}/rooms/{roomId}`.
4. `ownerId`, `uid`, `id`, and `createdAt` are immutable after creation; `createdAt` and `updatedAt` MUST equal `request.time`.
5. No client-side shadow fields, unbounded arrays, or oversized strings (>600 chars) are permitted.

## 2. "Dirty Dozen" Adversarial Payloads
1. Unauthenticated read/write to `/users/uid_1/buildings/b1` -> `PERMISSION_DENIED`.
2. Authenticated user `uid_2` attempting to `get` or `list` `/users/uid_1/residences` (PII leak of CCCD/phone) -> `PERMISSION_DENIED`.
3. Unverified email (`email_verified: false`) attempting `create` on `/users/uid_1/buildings/b1` -> `PERMISSION_DENIED`.
4. Spoofed `ownerId: "uid_2"` inside `/users/uid_1/rooms/r1` -> `PERMISSION_DENIED`.
5. Ghost/shadow field (`isAdmin: true` or `extraField: 1`) on `create` or `update` -> `PERMISSION_DENIED`.
6. Client-forged timestamp (`createdAt: "2020-01-01"`) instead of `request.time` -> `PERMISSION_DENIED`.
7. Resource poisoning: 2KB string in `{buildingId}` path variable or `code` field -> `PERMISSION_DENIED`.
8. Orphaned room write referencing non-existent `buildingId: "missing_b"` -> `PERMISSION_DENIED`.
9. Mutating immutable `ownerId` or `createdAt` during an `update` -> `PERMISSION_DENIED`.
10. Invalid room status enum (`status: "hacked"`) during `update` -> `PERMISSION_DENIED`.
11. Negative numeric values (`rentPrice: -5000`, `elecNew: -10`, `quantity: 0`) -> `PERMISSION_DENIED`.
12. `list` query without owner isolation or on root `/buildings` outside `/users/{userId}` -> `PERMISSION_DENIED`.
