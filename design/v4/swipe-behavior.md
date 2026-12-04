# Wipe — swipe voting (for the developer)

Status: confirmed by Dolev on 4 Dec 2026 (Asia/Jerusalem). Design closed the same day: version-2 character, navy palette, Plus Jakarta Sans SemiBold wordmark with a gold sparkle on the i (no perforated line).

## Directions (physical, not mirrored in RTL)

The feed is Hebrew RTL, but swipe axes follow the device, like a dating app:

- **Swipe right** (finger moves toward the right edge) = wipe up = like.
- **Swipe left** (finger moves toward the left edge) = wipe down = unlike.
- Do **not** flip these in RTL. A rightward drag is always a like.

The two roll buttons under the photo stay as a **tap fallback** (accessibility, and for anyone who does not want to drag). Tap gold/happy = like. Tap gray/disgusted = unlike. A tap is an immediate commit, with the same undo.

## Progressive reaction during the drag (before release)

The card and the matching roll react while the finger is down. Intensity follows horizontal displacement as a fraction of the **card width** (`dx / cardWidth`).

| Zone | Displacement | What happens |
|---|---|---|
| Dead / cancel | \|dx\| < 10% | No vote yet. Both rolls at rest. If the user had started a drag and comes back into this zone, the reaction eases off. Releasing here **cancels**. |
| Light reaction | 10–22% | The matching roll starts to react: a small smile+wink (right) or a slight disgusted face (left). Soft glow. Card tilts a little (~4°). A faint "Wipe up" / "Wipe down" label appears on the photo. |
| Medium reaction | 22–35% | Intensity scales **linearly** with distance. The roll grows, the glow strengthens, the face reads clearly, the card tilts more (~8°). Label is solid. |
| Commit zone | ≥ 35% | Full reaction: biggest roll, strong glow, fullest face (like: broad smile + wink; unlike: full disgusted face). Card tilt ~12–14°. Bold label. **Releasing here commits** the vote. Dragging farther can keep the same full state (clamp at 100% visual intensity). |

Suggested constants (easy to tune):

```
SWIPE_REACT_START = 0.10   // reaction starts
SWIPE_COMMIT      = 0.35   // commit on release
// visual intensity = clamp01( (abs(dx/cardWidth) - SWIPE_REACT_START) / (SWIPE_COMMIT - SWIPE_REACT_START) )
```

Returning the finger to the center (back under 10%) cancels; releasing there must not vote.

## After a vote

- The card leaves in the swipe direction (short ease), the next photo comes in.
- A small **undo** control appears for a few seconds (suggested 4–5s): Hebrew "ביטול", with an option to also show on the following card. Undo restores the photo and clears that vote.
- Decision 16a: other people see the like count and not wipe-downs, the progress bar, or the red danger state. The owner sees everything.

## Motion

- Follow the finger 1:1 horizontally, with a little vertical resistance.
- Tilt: `rotateZ = clamp(dx / cardWidth, -1, 1) * 14deg` (right tilt for a like).
- Respect "reduce motion": drop the tilt and scale, keep the label and a static full-size roll at the commit threshold, and keep tap fallback.

## Haptics (when the OS allows it)

A light tick when crossing 10%, a slightly stronger one when crossing 35%.

## Button placement (RTL)

In the feed card, the **up (like) roll sits on the RIGHT** and the **down (unlike) roll sits on the LEFT**. This matches both RTL reading and the swipe directions: dragging toward the right-hand roll is a like; dragging toward the left-hand roll is an unlike.

Tap fallback is the same: tap the right-hand gold/winking roll to like, tap the left-hand gray/disgusted roll to unlike.
