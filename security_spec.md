# Firestore Security Specification

## 1. Data Invariants
1. Public visitors (unauthenticated) may read the exhibition metadata (`/settings/exhibition`), artwork slots (`/artworks/{slotId}`), audio settings (`/settings/audio`), and audio chunks (`/audio_chunks/{chunkId}`) so shared gift links work on any browser without sign-in.
2. Public visitors CANNOT create, update, or delete any document in any collection.
3. Only a verified curator (`request.auth != null && request.auth.token.email_verified == true` AND either bootstrapped owner email `nguyenvuminhthuy16@gmail.com` or matching `ownerUid` in `/config/curator`) may write exhibition data, artworks, or audio.
4. Every document enforces strict `keys().hasAll(...)` and `keys().hasOnly(...)`, strict types, `.size()` bounds on all strings, `updatedBy == request.auth.uid`, and `updatedAt == request.time`.
5. No PII (emails, phone numbers, addresses) is stored in any publicly readable collection.

## 2. Adversarial "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. Unauthenticated write to `/artworks/1` -> DENIED (`request.auth == null`).
2. Signed-in non-curator user (different email, not ownerUid) writing `/artworks/1` -> DENIED (`!isCurator()`).
3. Unverified email (`email_verified: false`) attempting write -> DENIED (`!isVerifiedUser()`).
4. Spoofed `updatedBy` (`updatedBy != request.auth.uid`) -> DENIED.
5. Client-supplied fake timestamp (`updatedAt != request.time`) -> DENIED.
6. Shadow/ghost field injection (`{ ..., isAdmin: true }`) -> DENIED (`keys().hasOnly(...)`).
7. Oversized `imageDataUrl` (`> 600000` chars) -> DENIED (`size()` check).
8. Oversized document ID (`slotId` = 200 chars or non-numeric) -> DENIED (`isValidSlotId`).
9. Missing required field on create (`title` omitted) -> DENIED (`keys().hasAll(...)`).
10. Invalid type (`applyCyanotypeFilter: "true"` string instead of bool) -> DENIED.
11. Unauthenticated read of `/config/curator` -> DENIED.
12. Second user attempting to overwrite `/config/curator` after claim -> DENIED (`!exists(...)` fails and not bootstrapped admin).
