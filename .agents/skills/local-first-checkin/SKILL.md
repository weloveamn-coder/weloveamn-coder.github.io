---
name: local-first-checkin
description: >-
  Architecture pattern for high-concurrency QR check-in systems on GitHub Pages + Google Apps Script
  using Local-First static JSON lookup, Hybrid Lookup for walk-ins, and localStorage Batch Sync.
---

# Local-First + Batch Sync + Hybrid Lookup (Check-in)

Use this pattern when building or refactoring on-site check-in scanners backed by Google Apps Script (GAS) to avoid the 30-concurrent-execution limit.

## 1. Static JSON Sync (Zero-API Check-in)
- Schedule a GitHub Actions workflow (`*/5 * * * *`) to call GAS (`action: 'export_attendees'`) and write `data/attendees.json`.
- On scanner startup, load `data/attendees.json` into an in-memory `Map` (`localAttendeeMap`) and mirror it to `localStorage` for offline resilience.

## 2. Hybrid Lookup on Scan
1. **Local-First (0s)**: Check `localAttendeeMap.get(epassId)` first. If found, check local duplicate set, mark checked in, and queue for batch sync.
2. **Walk-in Fallback**: If not found in `localAttendeeMap`, send `action: 'verify_ticket'` to GAS for that single ticket.
3. **Cache on Hit**: When GAS returns a valid record, store it in `localAttendeeMap` + `localStorage` immediately so subsequent scans at any booth hit locally.

## 3. Batch Sync
- Append scan events to `localStorage` (`w5_pending_sync_queue`).
- Flush to GAS (`action: 'batch_checkin'`) every 15–30 seconds or when the queue reaches 20–50 items.
- Keep failed/offline items in `localStorage` and retry on the next interval.
