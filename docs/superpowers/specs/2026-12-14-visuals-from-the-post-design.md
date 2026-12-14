# Code, product screens and diagrams from the post

Approved by Tural on 2026-12-14.

**Why.** Videos were vague: viewers should see the new button, menu or API that the narrator talks about.

**Goals**
- Code from the post is shown exactly, and a storyboard for a post that has code must show some.
- Product screens and diagrams in the post are redrawn in code, animated, with the named part highlighted.

**Non-goals / anti-goals.** Never show a blog's image file, a company logo, or an invented screen. No generated
images, no paid services.

**Approaches**
- *Redraw in code from a fixed set of pieces* (picked): sharp, readable on a phone, animated, on-brand. Simplified.
- *Show the blog's screenshots with credit*: most exact, but a copyright risk and unreadable without zooming.
- *AI image generation*: garbles text and invents interface parts.

**Design**
- `article <id>` also saves the post's useful pictures to `storyboard-queue/images/<id>/` for Claude to look at, and
  the article text to `storyboard-queue/articles/<id>.txt` for the checks. Both are deleted when the video is done.
- New scene types: `screen` (window with sidebar, menu, button, toggle, tabs, rows, messages, terminal) and
  `diagram` (rows of boxes with arrows). Parts light up at their `cue`. Screens carry a "Simplified view" label.
- Checks: code lines must occur in the post in the same order (spacing and line breaks are free); a post with code
  needs a code scene. Screen names that the post's text does not contain are listed in the Telegram message and
  the Sheet.
- Pictures are untrusted: only https from public host names, checked by content, size-capped, never rendered.
