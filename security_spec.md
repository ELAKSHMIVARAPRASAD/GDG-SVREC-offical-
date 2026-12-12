# GDG SVREC Firestore Security Specification

## 1. Data Invariants
1. **Default-Deny Catch-All**: Any path not explicitly matched is denied (`allow read, write: if false`).
2. **PII Isolation**: Public directory profiles (`/memberProfiles/{memberId}`) never store email or phone. Private contact info (`/memberPrivate/{memberId}`) and event registrations (`/publicEvents/{eventId}/registrations/{registrationId}`) are readable ONLY by the owning verified user (`request.auth.uid == userId`) or a verified Admin.
3. **Master Gate for Event Registrations**: An event registration under `/publicEvents/{eventId}/registrations/{registrationId}` can ONLY be created if the parent `/publicEvents/{eventId}` exists AND `registrationClosed == false`.
4. **No Self-Assigned Privileges**: Regular users cannot write to `/admins/{uid}`, cannot set `title: 'Organizer'` on self-created profiles, and cannot self-approve their own event registrations (`approvalStatus` must be `'pending'` on create).
5. **Strict Schema & Immutability**: Every create checks required + allowed keys (`hasAll` + `hasOnly`), string `.size()` bounds, regex patterns, and server timestamp (`createdAt == request.time`). Every update runs the validation blueprint first, uses `affectedKeys().hasOnly(...)`, and enforces immutable ownership/timestamp fields.
6. **Terminal State Locking**: Once an event registration is `'approved'` or `'declined'`, non-admin users cannot modify it. Once a work allotment reaches `reviewStatus == 'Approved'`, non-admin assignees cannot modify it. Admin audit logs (`/adminActivityLogs/{logId}`) are append-only (no updates or deletes).
7. **Selected-Member Work Permission Gate**: Only Admins can create/update/delete `/workPermissions/{memberKey}` and create/delete `/workAllotments/{taskId}`. Eligible roles are strictly `Organizer`, `Core Member`, and `Associate Team`. Revoking `enabled: false` synchronously blocks the member from reading or updating any `/workAllotments/{taskId}`. Permitted members can ONLY read and update `['status', 'progress', 'progressNote', 'submissionUrl', 'updatedAt']` on their own allotted work (`assigneeKey == authEmailKey()`).
8. **Selected-Member Meetings & Roadmap Gate**: `/teamMeetings/{meetingId}` and `/teamRoadmap/{itemId}` are strictly Admin-writable. Reading (`get`/`list`) is allowed ONLY for verified Admins OR verified Organizers, Core Team, and Associate Team members whose `/workPermissions/{authEmailKey()}` record has `meetingsEnabled == true` (for meetings) or `roadmapEnabled == true` (for roadmap). Community Members and unpermitted team members are denied.

## 2. Adversarial Payloads (All Must Return PERMISSION_DENIED)
1. **Unauthenticated PII Read**: Unauthenticated `get` on `/memberPrivate/user-1`.
2. **Cross-User PII Read**: Signed-in user `uid-A` reading `/memberPrivate/uid-B`.
3. **Cross-User Registration List**: Signed-in user `uid-A` listing `/publicEvents/evt-1/registrations` without scoping to `userId == uid-A`.
4. **Unverified Email Admin Spoof**: Token with `email: 'basavaraju@svrec.ac.in'` and `email_verified: false` attempting to create `/publicEvents/evt-spoof`.
5. **Privilege Escalation**: Non-admin user creating `/admins/uid-attacker` or `/workPermissions/attacker_svrec_ac_in`.
6. **Closed Event Registration Bypass**: Creating a registration under `/publicEvents/evt-closed/registrations/reg-1` where parent `registrationClosed == true`.
7. **Orphaned Registration**: Creating a registration under `/publicEvents/nonexistent-evt/registrations/reg-2`.
8. **Self-Approval Bypass**: Regular user creating a registration with `approvalStatus: 'approved'` or updating a work allotment's `reviewStatus` to `'Approved'`.
9. **Shadow Field Injection**: Creating a registration or work allotment with an extra ghost key `{ ..., isAdmin: true }`.
10. **Invalid Format / Out-of-Range Progress**: Creating a registration with `phone: '123'` or updating a work allotment with `progress: 999`.
11. **ID Poisoning**: Writing to `/memberProfiles/` or `/workAllotments/` with a 200-char ID or invalid characters `../admin`.
12. **Timestamp / Audit Tampering**: Creating a doc with a forged client `createdAt` or updating/deleting an entry in `/adminActivityLogs/{logId}`.
13. **Non-Admin Work Allotment Attempt**: Permitted Core Member attempting to `create` a new `/workAllotments/task-rogue` document.
14. **Revoked / Unselected Member Access**: Team member without an active `enabled: true` `/workPermissions/{memberKey}` doc attempting to read or update `/workAllotments/task-1`.
15. **Cross-Assignee Work Tampering**: Permitted Core Member A attempting to update progress on Core Member B's `/workAllotments/task-B`.
16. **Approved Work Terminal Lock Bypass**: Permitted assignee attempting to modify an already `Approved` work allotment.
17. **Unpermitted Meeting Minutes Read**: Team member with `meetingsEnabled: false` (or Community Member) attempting to read `/teamMeetings/mtg-1`.
18. **Unpermitted Yearly Roadmap Read**: Team member with `roadmapEnabled: false` (or Community Member) attempting to read `/teamRoadmap/cal-1`.
19. **Non-Admin Meeting Minutes Tampering**: Permitted Core Member attempting to `create` or `update` `/teamMeetings/mtg-rogue`.
20. **Non-Admin Yearly Roadmap Tampering**: Permitted Associate Team member attempting to `create` or `delete` `/teamRoadmap/cal-1`.
