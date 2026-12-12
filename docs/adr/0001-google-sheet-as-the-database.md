---
status: accepted
date: 2026-12-10
---

# Google Sheet as the pipeline's database

## Context

The pipeline needs to store sources, every post it has seen, and one record per video. Tural is the only
operator and wants to add sources and read results without code, a server or a database to look after.

## Decision

One Google Sheet holds all state in three tabs: **Resources** (sources, edited by Tural), **Seen** (dedup log)
and **Videos** (one row per video, with status). `src/google/sheet-schema.ts` describes every tab once. Rows are
read by header name, not by position, so Tural can reorder columns or add his own.

## Consequences

- No hosting cost, and Tural edits sources in a familiar UI.
- No transactions or locking: two runners writing to the same Sheet could race. Only one scheduler may run at a
  time ([ADR-0003](0003-github-actions-as-the-scheduler.md)), and the GitHub workflow has a concurrency group.
- Sheets API quotas and row limits are far above what an hourly job needs.
- Moving to a real database later means rewriting `src/google/sheets.ts` and the schema module, not the pipeline.
