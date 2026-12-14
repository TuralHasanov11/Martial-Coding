---
status: accepted
date: 2026-12-14
---

# Product screens are redrawn in code, never copied from the post

## Context

Videos explained new features without showing them. Posts often have screenshots and diagrams, but those belong to
Microsoft, Anthropic and others, the channel earns money, and a desktop screenshot is unreadable on a phone.

## Decision

The `article` command saves the post's pictures for the Claude task to look at. Claude describes the part that matters
with a fixed set of elements (menu, button, toggle, message, terminal and so on) in a `screen` scene, or boxes and
arrows in a `diagram` scene, and the renderer draws and animates it. Screens are labelled "Simplified view". The
picture files are never shown and are deleted when the video is done. Code is copied from the post and compared with it.

## Considered options

- **The post's own screenshots with a credit:** most exact, but a credit is not permission.
- **AI image generation:** garbles text and invents buttons, and usually costs money per image.

## Consequences

- Claude can misread a picture. Names missing from the post's text are reported for Tural to check, not blocked,
  because many names appear only in the picture.
- Looking at pictures uses more of the Claude plan; at most 8 are saved and the instructions say to open at most 4.
- Pictures are one more untrusted input. Only https addresses on public host names are fetched, files are checked by
  content and capped at 8 MB, and the storyboard is still the only thing the task can produce.
