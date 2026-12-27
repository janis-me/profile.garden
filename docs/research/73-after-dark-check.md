# Are there too many "after dark" places?

Checked on build `2026-12` on 2026-12-27. The numbers describe the names before the corrections at the end.

## Answer

The number is high but mostly right. 220 of 846 neighbourhoods carry the tag, with 610,180 of 2,291,967 gardens (27 %).
The measurements support about 17 % of the gardens clearly and most of the rest. Neighbourhoods with 39,693 gardens
(1.7 %) have little support. The tag also covers two different things, and that makes it look more common than one would
expect.

## Method

The tag was given by an AI model that read the card of each group. This check does not use the tag. It measures three
signs for every garden:

1. **Label.** The account has one of the labels `porn`, `sexual`, `nudity` or `graphic-media`.
2. **Bio.** The bio has a word such as "nsfw", "18+", "minors do not interact", or a common Korean, Japanese, Chinese or
   Portuguese equivalent. The word list is rough, and it has no Thai.
3. **Follows.** The share of the account's follows that go to labelled accounts, counting only accounts that were
   candidates for a garden. Over the whole map it is 3.9 %.

"Any sign" below means a label, such a bio, or at least 10 % of the follows going to labelled accounts.

## Results

- 67 % of the gardens in tagged neighbourhoods have any sign, against 5 % in the others.
- Over the whole map 21 % have any sign, and 84 % of those live in a tagged neighbourhood.
- Only 1.5 % of the gardens have a label. A tagged region has 1 to 9 %. Labels alone therefore look as if the tag were
  wrong, but few accounts label themselves.
- The share of members who send at least 5 % of their follows to labelled accounts separates tagged from untagged
  neighbourhoods almost perfectly (0.99, where 1 is perfect and 0.5 is chance).

The tagged neighbourhoods are of two kinds:

| Kind | Neighbourhoods | Gardens |
| --- | --- | --- |
| Most members follow labelled accounts: creators, and many Korean, Chinese and gear groups | 138 | 16.5 % |
| Most members do not: mainly character art and furry art, with "nsfw" or "18+" in about half of the bios | 82 | 10.1 % |

## Tags that look wrong

Tagged, but the signs are weak:

| Id | Name | Any sign | Remark |
| --- | --- | --- | --- |
| L2-208 | Lapa | 15 % | Follows Brazilian politics and pop charts |
| L2-246 | Drag Brunch | 18 % | Drag, pop music and nightlife |
| L2-497 | Mirror World | 14 % | VRChat players |
| L2-678 | Blue Archive | 10 % | Anime art |
| L2-271 | Shipyard Tales | 7 % | Fan fiction; also its town Romance Row (L1-182) |

Drag Brunch matters most: "gay" is one of the most typical words in its bios. That is no reason for the tag, which must
never say something about sexuality.

The Thai and Japanese massage places (L2-268, L2-592, L2-145, L2-194, L2-789) also measure low, but the accounts
they follow are mainly massage salons and hosts, some marked 18+, so the tag probably fits. The word list misses them.

Not tagged, but the signs are strong:

| Id | Name | Any sign | Remark |
| --- | --- | --- | --- |
| L2-634 | Hard Rock Cafe | 97 % | Mostly follows adult creators. The name and "music, small talk" are plainly wrong |
| L2-819 | Soft Paws | 64 % | Like its tagged neighbours in furry art |
| L2-595 | Tail End | 60 % | The same |

## What was changed

- The eight neighbourhoods above and the town Romance Row were corrected in `names.json`. Hard Rock Cafe is now called
  Neon Jukebox.
- The tag was split. "after dark" stays for the first kind (137 neighbourhoods, 16.5 % of the gardens). Places that are
  mainly about drawn art have "18+ art" (81 neighbourhoods, 9.8 %). Both keep `adult: true`. The split follows the other
  tags of a place, not the measurement, so a few places are on another side than in the table of the two kinds.

Still open: measure the share of follows in the `cards` step and put it on the card next to the label share, so whoever
writes the names sees it.
