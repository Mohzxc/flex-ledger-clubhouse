# Gym Management System — plan

Based on SRS_Final.docx (sections 1–5 and the use case, activity, sequence, class and data flow diagrams).

## What the SRS already covers

Login with two roles, entry validation, payment logging, expiration calculation, freeze, expiring-account alert, business reports, audit trail, plus rules for speed (under 2 seconds), role separation and the "expired members cannot enter" rule.

## What is missing or inconsistent in the SRS

| Gap found | How the build resolves it |
| --- | --- |
| "Register New Member" is in the use case diagram but has no feature section | Add a registration screen: full name, contact number, auto-generated Member ID |
| "Manage Staff Accounts" has no feature section | Admin screen to create, deactivate and reactivate staff accounts |
| MembershipPlan is in the class diagram but nobody manages plans | Admin screen to add, edit and retire plans (name, duration in days, price) |
| Freeze is specified, unfreeze is not | Unfreeze restores the stored remaining days: new expiration = today + days remaining |
| Renewing before expiry is undefined (4.4 says "current date + duration", which would lose paid days) | Renewal extends from the current expiration date if still active, otherwise from today |
| Audit trail mentions "Cancel Transaction" and "Delete Profile" but neither feature exists | Admin can void a payment (with a reason) and archive a member; both are audited, nothing is hard-deleted |
| Use case diagram has "Export Report" and "Filter Audit Logs" with no detail | CSV export of reports; audit filters by date, staff member and action type |
| "Send Notification" on freeze has no channel defined | On-screen confirmation only; no SMS or email (listed as optional) |
| Activity diagram routes card payments to a payment gateway that the SRS never specifies | Card is recorded as a payment method only (paid on the gym's own card machine); no online gateway |
| Denied entries: unclear if they are logged | Every scan is logged, granted or denied, with the reason |
| Unknown Member ID, archived member, frozen member at the door | Denied with a specific reason shown ("Not found", "Frozen", "Expired", "No subscription") |
| Accidental double scan | A repeat scan within 1 minute shows the result again without adding a second attendance entry |
| No rule for how the first Administrator account comes to exist | One-time setup screen, shown only while no Administrator exists |
| Session is "time-bound" with no duration | Automatic sign-out after 30 minutes of inactivity |
| No amount validation rule | Amount defaults to the plan price, must be greater than zero; a different amount requires a note |
| SRS names MySQL; the class diagram stores a status string that can go stale | See "Deviations" below; status is always derived from dates so it can never be wrong |
| Nightly 2:00 AM backup (5.2) | Cannot be confirmed from inside the app; Admin gets a "Download full backup" button instead. To be stated as a known limitation |

## What will be built

Shared
- Sign-in screen with username and password, sending each person to their own dashboard
- Layout that works on reception desktops and tablets

Staff (Receptionist)
- Check-in screen: one large always-focused scan box (USB barcode scanners type like a keyboard, so they work with no extra hardware setup), big green "Access Granted" or red "Access Denied" result, and a highlighted warning when 3 or fewer days remain
- Members: search, register, view profile with status, expiration date, payment and visit history
- Take payment: pick member, pick plan, cash or card, confirm, then a printable receipt showing the new expiration date
- Freeze and unfreeze from the member profile

Administrator
- Everything staff can do
- Dashboard: revenue and attendance charts, active / expiring / expired / frozen counts
- Reports: date range, revenue by day, by plan, by payment method and by staff member, attendance by day, CSV export
- Audit log: read-only, filterable, visible to Administrators only
- Staff accounts and membership plans
- Void payment, archive member, download backup

## Assumptions to confirm

- Currency shown as EGP
- Starter plans, editable by the Administrator: 1 month (30 days), 3 months (90 days), 6 months (180 days), 12 months (365 days), with placeholder prices
- Member IDs look like GM-000123 and are generated automatically
- No limit on how long or how often a membership can be frozen
- A few sample members are included so the screens are not empty for the coursework demo

## Build order

1. Turn on Lovable Cloud, create the data structure, access rules and starter plans
2. Sign-in, first-Administrator setup, role-based dashboards and navigation
3. Members: register, search, profile
4. Payments, expiration calculation, receipt
5. Check-in screen with entry log and expiring warning
6. Freeze and unfreeze
7. Audit trail recording, then the Administrator audit screen
8. Reports, charts, CSV export
9. Staff accounts, plan management, void payment, archive member, backup download
10. Tests for the business rules, then a full walk-through as Staff and as Administrator

## Technical details

Data (maps one-to-one to the class diagram)
- profiles (SystemUser: username, full name, status) with roles in a separate user_roles table (admin, staff), never on the profile itself
- members (MemberProfile, plus member_code, archived flag, registered_by)
- membership_plans (name, duration_days, price, active)
- subscriptions (member, plan, start_date, expiration_date, frozen_at, frozen_days_remaining)
- payments (member, subscription, staff user, amount, method enum cash/card, voided_at, void_reason)
- entry_logs (member or raw scanned code, timestamp, result, denial reason, expiration_warning)
- audit_logs (actor, action, target table and id, before/after details, timestamp)

Rules enforced in the database, not only on screen
- Row-level security: staff cannot read audit_logs, reports, staff accounts or plan editing; checked through a security-definer has_role function
- audit_logs is append-only: no update or delete policy for anyone, rows written by triggers on members, subscriptions, payments, plans and roles
- Payment, subscription creation or extension and the audit row happen in one database function so they succeed or fail together
- Check-in is a single database function that looks up the code, decides the result and writes the entry log, keeping the response well under 2 seconds; member_code is indexed
- Status (Active, Expiring, Expired, Frozen, None) is computed from expiration_date and frozen_at, so "Expired" needs no nightly job

Application
- Server functions for privileged work (creating staff accounts, reports, void, backup export), each checking the caller's role itself
- Pages behind sign-in, admin pages behind the admin role as well
- Usernames are mapped to accounts internally, since Cloud sign-in is email-based; passwords are hashed by Cloud
- Charts with the existing chart component; filters and date ranges kept in the page address
- Pure functions for expiration, renewal, freeze/unfreeze, access decision and the 3-day warning, with unit tests taking expected values from the SRS

Deviations from the SRS to state in the coursework
- Database: Lovable Cloud's relational database (PostgreSQL) instead of MySQL. The constraint in 2.5 is "relational database (e.g., MySQL)", so the integrity requirement is still met with foreign keys from payments to members and staff
- Architecture: MVC maps to database tables and functions (Model), pages (View), server functions (Controller)
- 99.9% uptime and the 2:00 AM backup are hosting properties and cannot be demonstrated by the app itself

## Optional ideas

- A revised SRS document (Word) with the missing feature sections and the fixes above, ready to submit
- Printable member card with a barcode
- SMS or email renewal reminders and freeze notifications
- Freeze limits (maximum days or times per subscription)
- Online card payments
