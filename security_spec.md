# CargoGuard Vault Security Specification (Phase 0)

## 1. Data Invariants
1. **Authenticated & Verified Access Only**: No unauthenticated or unverified email token may read, list, or mutate any collection (`users`, `authorized_personnel`, `shipments`, `checkpoints`, `fraud_alerts`).
2. **Facility Ownership Isolation**: Every personnel, shipment, checkpoint, and fraud alert document binds `ownerId == request.auth.uid` on creation, and `ownerId` and `createdAt` are strictly immutable on update. List queries enforce `isAdmin() || resource.data.ownerId == request.auth.uid` server-side.
3. **Referential Integrity on Manifests & Alerts**: A `Shipment` cannot be created unless both `driverId` and `receiverId` reference existing documents in `authorized_personnel`. A `FraudAlert` cannot be created unless `shipmentId` references an existing document in `shipments`.
4. **Immutable Custody & Audit Trails**: `checkpoints` and `fraud_alerts` cannot be deleted; `checkpoints` cannot be modified after creation; resolved `fraud_alerts` and `Verified & Completed` shipments are locked against further client mutation unless performed by an authorized Admin.
5. **Strict Server Timestamps & Bounded Payloads**: All `createdAt` and `updatedAt` fields must equal `request.time`. All strings, IDs, enums, and compressed portrait/snapshot payloads are strictly type- and size-bounded to prevent resource exhaustion and shadow-field injection.

## 2. Adversarial "Dirty Dozen" Payloads
1. **Unauthenticated Read/Write**: Request with `auth == null` attempting `get` or `list` on `/authorized_personnel` -> `PERMISSION_DENIED`.
2. **Email Spoofing (`email_verified: false`)**: Request claiming admin email with `email_verified == false` -> `PERMISSION_DENIED`.
3. **Shadow Field Injection**: `create` on `/authorized_personnel` containing an extra undeclared field `{ isVerified: true }` -> `PERMISSION_DENIED` (`keys().hasOnly(...)`).
4. **Owner Spoofing**: `create` on `/shipments` with `ownerId` set to another user's UID -> `PERMISSION_DENIED`.
5. **Orphaned Shipment Manifest**: `create` on `/shipments` referencing a non-existent `driverId` -> `PERMISSION_DENIED`.
6. **ID Poisoning**: Single-document `create` with a 500-character or special-character document ID (`../admin`) -> `PERMISSION_DENIED` (`isValidId`).
7. **Timestamp Forgery**: `create` or `update` supplying a past/future client timestamp instead of `request.time` -> `PERMISSION_DENIED`.
8. **Terminal State Tampering**: Non-admin attempting to update a `Shipment` whose `status` is already `Verified & Completed` -> `PERMISSION_DENIED`.
9. **Value Poisoning on Whitelisted Update Key**: Updating `Shipment.status` to an invalid string `"HACKED"` or 50KB string -> `PERMISSION_DENIED` (`isValidShipment`).
10. **Audit Log Deletion / Tampering**: Attempting to `delete` a `fraud_alerts` document or `update` a `checkpoints` document -> `PERMISSION_DENIED`.
11. **Blanket Collection Scrape**: `list` query on `/fraud_alerts` without filtering to `ownerId == request.auth.uid` (when non-admin) -> `PERMISSION_DENIED`.
12. **Self-Role Escalation on `/users/{uid}`**: User attempting to create `/admins/{uid}` or set `uid` mismatch on `/users/{uid}` -> `PERMISSION_DENIED`.
