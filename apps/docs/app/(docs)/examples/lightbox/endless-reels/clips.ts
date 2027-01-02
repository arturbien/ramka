/**
 * Free portrait clips from Mixkit (720×1280 H.264, 2–6 MB). Each has a
 * `thumb-720-0` still that is its opening frame, so the tile, the poster and
 * the first decoded frame are the same picture.
 */
export interface Clip {
  id: number;
  author: string;
  caption: string;
}

export const CLIPS: Clip[] = [
  { id: 43785, author: '@wanderlina', caption: 'Golden hour from the top' },
  { id: 52079, author: '@liftwithleo', caption: 'Leg day, no excuses' },
  { id: 1213, author: '@saltyhair', caption: 'Barefoot season' },
  { id: 44600, author: '@kenji.fc', caption: 'Matchday ready' },
  { id: 1183, author: '@slowmornings', caption: 'Sun over the hills' },
  { id: 1793, author: '@desk.diaries', caption: 'Late night, one lamp' },
  { id: 50000, author: '@uvstudio', caption: 'Glow paint, one take' },
  { id: 1214, author: '@duskchaser', caption: 'Walking into the sunset' },
  { id: 1232, author: '@neonnights', caption: 'Under the neon' },
  { id: 1468, author: '@tinyjungle', caption: 'Blink and you miss it' },
  { id: 40066, author: '@dustroads', caption: 'Nothing but desert' },
  { id: 1965, author: '@smoke.lab', caption: 'Smoke study #4' },
  { id: 51501, author: '@droneday', caption: 'Over the mangroves' },
  { id: 2381, author: '@solderjoy', caption: 'Tiny city of copper' },
  { id: 1227, author: '@streetfits', caption: 'Monday fit check' },
  { id: 43000, author: '@mo.frames', caption: 'Portrait in violet' },
  { id: 1178, author: '@fieldnotes', caption: 'Weeds in the breeze' },
  { id: 1547, author: '@twocats', caption: 'Dinner is served' },
  { id: 51187, author: '@glowroutine', caption: 'Sunday skincare' },
  { id: 1181, author: '@bloomwatch', caption: 'Spring came early' },
  { id: 44852, author: '@inkandpaper', caption: 'Writing letters again' },
  { id: 1165, author: '@boardwalkbound', caption: 'Umbrella season' },
  { id: 1208, author: '@saltyhair', caption: 'Low tide walk' },
  { id: 1259, author: '@poolside.co', caption: 'Floating through August' },
  { id: 1188, author: '@fieldnotes', caption: 'Branches, swaying' },
  { id: 1968, author: '@smoke.lab', caption: 'Smoke study #7' },
  { id: 51343, author: '@northpole.post', caption: 'Checking the list twice' },
];

export function clipVideo(id: number): string {
  return `https://assets.mixkit.co/videos/${id}/${id}-720.mp4`;
}

export function clipPoster(id: number): string {
  return `https://assets.mixkit.co/videos/${id}/${id}-thumb-720-0.jpg`;
}

/** A third of the poster's bytes: enough for a grid tile, and a page of them doesn't crowd out the next clip. */
export function clipThumb(id: number): string {
  return `https://assets.mixkit.co/videos/${id}/${id}-thumb-360-0.jpg`;
}
