# Visual redesign: from text RPG to an interactive world

## Removed (code deleted, not hidden)
- The scene engine and its five scripted scenes (Silent Lift, Breathing Garden, Sleeping Machine, Empty Nest, Glimmerjaw).
  Everything they gave is now reachable through objects: sites with tool-gated actions, trait grants, pickups.
- Text combat logs, "tells", attack and damage prose, the story text of outcomes, exploration reports, the old
  option-row lists, hero banners and intro paragraphs on every screen, the health strip in the top bar.
- Save fields `encounter` and `note` (save version 6 drops them; older saves convert).

## Replaced with
| Before | Now |
| --- | --- |
| Option lists | Tappable objects in an illustrated scene, with lock and tool badges and deposit pips |
| Combat log | Arena animation, intent icon above the creature, four condition pips, hearts and injury marks |
| Exploration report | The scene itself, plus short toasts and floating gain/hurt effects |
| Character sheet | Paper doll with equipment slots; injuries and traits as tappable marks |
| Scene dialogue | Site actions (dig, pry, climb, listen) shown as icons |

## Hex distribution
Home region ~37 hexes. Most are plain and searchable (limited searches, salvage tables by theme). About a third hold one
special site that needs a tool or trait; none holds more than two. Tools and traits open extras, never ordinary play.

## Enemy presence
- A visible guard blocks searching, working sites and picking things up until it is dealt with (fight or avoid).
- A hidden lurker does not block anything. It can wake when you search its hex or work a trigger action
  (digging out the rotunda, mining the vein, digging fossils): an ambush fight begins. Chances are 15-30%, and a content
  setting `ambushRate` scales all of them (0 makes the world quiet).
- A cleared guard or lurker stays cleared; the hex is not used up.

## Still to do
Art is simple drawn SVG; no sound; fight animations are basic; balance numbers are first guesses; the Refuge,
Defense and Map views still have placeholder parts; no other players yet.
