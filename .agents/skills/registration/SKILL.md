---
name: registration
description: >-
  Workflow and guidelines for the event registration form, validation,
  e-pass/QR generation, and Google Apps Script submission in index.html.
  Use when modifying registration fields, form validation, e-pass cards,
  or registration API payloads (separate from on-site check-in).
---

# Event Registration Workflow

Use this skill when working on the **attendee registration** flow (`index.html`, `epass-card.js`, `crypto-helper.js`), keeping it separate from the on-site check-in scanner (`local-first-checkin`).

## Key Files
- `index.html` — Main registration form, UI, validation, and GAS submission.
- `epass-card.js` — E-Pass / QR code card generation and rendering after registration.
- `crypto-helper.js` — Client-side encryption/hashing helpers used by the registration flow.

## Guidelines
1. **Form & Validation**: Keep client-side validation clear and consistent with the Google Sheet / GAS schema before submitting.
2. **E-Pass Generation**: Ensure any changes to attendee fields or IDs stay compatible with `epass-card.js` and the QR payload expected by `checkin/`.
3. **Separation of Concerns**: Do not mix on-site check-in patterns (such as `localAttendeeMap` or `w5_pending_sync_queue` batch sync) into the registration submission flow.
