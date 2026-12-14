# Subscribe scene at the end of every video

Approved by Tural on 2026-12-14.

**Why.** Turn more viewers into subscribers and make the channel recognisable. Nothing from the logo or banner
appeared in the videos, and the accent colour changes per video.

**Goals**
- Every video ends on a "like and subscribe" scene drawn from `docs/logo-b.png` and `docs/banner-b.png`.
- Always the brand colours (violet to cyan), whatever the video's accent.
- Videos may be as long as a YouTube Short can be (180 s), no longer about a minute.

**Non-goals.** No new narration (the outro already asks to subscribe), no extra Claude work, no storyboard changes:
queued storyboards get the scene too.

**Approaches**
- *Replace the frozen topic card* (picked): short ending. A viewer who pauses at the end sees the brand, not the
  topic. The thumbnail keeps the topic card.
- *Add it after the topic card*: keeps both, but about 6 s without speech.
- *Show the PNG files*: rejected; they are 16:9 and 1:1, cannot move, and blur when scaled.

**Design**
- 3.6 s, starting just after the last word. The logo ring draws itself, the wordmark rises, the belt sweeps in from both
  sides, the knot snaps tight (impact), Like is pressed (pop), Subscribe is pressed (chime). Still from 2.6 s on.
- Redrawn as vectors. Text and buttons stay inside the Shorts safe area; only the belt runs edge to edge.
- Frame numbers live in `remotion/timing.ts`, shared by picture and sound.
- `MAX_VIDEO_SECONDS` defaults to 180. Instructions say: as long as the topic needs, never padded.
