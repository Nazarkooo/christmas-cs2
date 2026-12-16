// Default soundtrack: real Christmas recordings that are in the public domain
// (U.S. Army Band "Pershing's Own" chorus and U.S. Air Force Heritage of America Band; works of the U.S. Government),
// streamed from Wikimedia Commons. MP3 transcode first (Safari), original Ogg as fallback.
// Admins can replace them with their own licensed tracks in Admin → Settings.
export type Track = { title: string; sources: string[] };

// Default soundtrack: "Щедрик" (M. Leontovych) sung in Ukrainian by Oleksandr Koshyts' Ukrainian National Chorus,
// New York, 1922 — the first recording of the song; public domain, hosted on Wikimedia Commons. Loops.
export const DEFAULT_TRACKS: Track[] = [
  { title: 'Щедрик — Український національний хор О. Кошиця, 1922', sources: [
    'https://upload.wikimedia.org/wikipedia/commons/transcoded/6/6b/Shchedryk%27s_%22Carol_of_the_Bells%22_%281922%29.oga/Shchedryk%27s_%22Carol_of_the_Bells%22_%281922%29.oga.mp3',
    'https://upload.wikimedia.org/wikipedia/commons/6/6b/Shchedryk%27s_%22Carol_of_the_Bells%22_%281922%29.oga',
  ] },
];
