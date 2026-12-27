// On a phone held upright the editor is a sheet in the lower half (plot.css has the same query).
import { media } from '../ui/media.ts';

const upright = media('(max-width: 600px) and (orientation: portrait)');

export const isSheet = upright.matches;
export const useSheet = upright.useMatches;
