# Firestore Security Specification

## 1. Data Invariants
1. A user profile (`users/{userId}`) cannot be created with `role == 'admin'` or inflated credits by a non-admin caller.
2. A user can only deduct their own credits (`incoming.credits <= existing.credits`), never self-grant credits or elevate their plan/dailyLimit.
3. Every folder, project, character, mediaAsset, and generationJob strictly belongs to `ownerId == request.auth.uid` on create and cannot have `ownerId` reassigned on update.
4. Every scene in `projects/{projectId}/scenes/{sceneId}` must belong to an existing parent project owned by `request.auth.uid` (Master Gate via `get()`).
5. All document IDs match `^[a-zA-Z0-9_-]+$` (`<= 128` chars), and all strings/arrays have explicit size limits.
6. All `create` and `update` operations validate `request.auth.token.email_verified == true` and enforce server timestamps (`request.time`).
7. PII (`users/{userId}`) is strictly limited to the owner or verified admin (`isAdmin()`).
8. `adminConfig/{configId}` is writable only by verified admins.

## 2. Adversarial Payloads (The Dirty Dozen)
1. Shadow Field Injection on Project Create: `{ id: "p1", ownerId: "u1", ..., isFeatured: true }` -> `PERMISSION_DENIED` (blocked by `hasOnly`).
2. Self-Assigned Admin Role on User Create: `{ uid: "u1", role: "admin", credits: 999999, ... }` -> `PERMISSION_DENIED`.
3. Self-Grant Credits on User Update: `{ credits: 50000, updatedAt: serverTimestamp() }` -> `PERMISSION_DENIED`.
4. Unverified Email Spoof claiming Admin: `{ email: "kinnubuggu1825@gmail.com", email_verified: false }` -> `PERMISSION_DENIED`.
5. Cross-Tenant Project Read/List: Querying `projects` without `where('ownerId', '==', uid)` -> `PERMISSION_DENIED`.
6. Orphan Scene Injection: Creating scene under `projects/foreignProject/scenes/s1` -> `PERMISSION_DENIED` (Master Gate `get()`).
7. ID Poisoning: Document ID of 500 chars or containing `../` -> `PERMISSION_DENIED` (`isValidId`).
8. Unbounded Array / Type Poisoning: `characterIds: ["a","b","c","d","e","f","g"]` or `[123]` -> `PERMISSION_DENIED`.
9. Timestamp Forgery: `createdAt: new Date(0)` instead of `request.time` -> `PERMISSION_DENIED`.
10. Owner Transfer on Update: Changing `ownerId` on an existing character or project -> `PERMISSION_DENIED`.
11. Non-Admin Writing Global `adminConfig`: Updating credit costs as a creator -> `PERMISSION_DENIED`.
12. Value Poisoning on Scene Update: Sending 10KB string into `aspectRatio` -> `PERMISSION_DENIED`.
