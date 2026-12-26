// How large people are in this world; everything they use is sized to fit (assets/, worldgen's plot borders). The
// characters are drawn like children: the head is a third of the figure, the shoulders are at half its height and it is
// 0.6 times as wide as high. So a bench for two is longer than a real one, and a fence that a person looks over is lower.

/** Height of a full sprite frame (m). Most characters fill their frame. */
export const FIGURE_HEIGHT = 1.5;
/** The eyes of the player in first person above the ground (m): a little higher than drawn, to look over the fences. */
export const EYE_HEIGHT = 1.2;
/** What the camera behind the player looks at (m above the ground). */
export const CHEST_HEIGHT = 0.95;
/** The top of a skateboard's deck above the ground (m). */
export const DECK_HEIGHT = 0.17;
