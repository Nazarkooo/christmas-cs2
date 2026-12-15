// Default soundtrack: real Christmas recordings that are in the public domain
// (U.S. Army Band "Pershing's Own" chorus and U.S. Air Force Heritage of America Band; works of the U.S. Government),
// streamed from Wikimedia Commons. MP3 transcode first (Safari), original Ogg as fallback.
// Admins can replace them with their own licensed tracks in Admin → Settings.
export type Track = { title: string; sources: string[] };

export const DEFAULT_TRACKS: Track[] = [
  { title: "Hark! The Herald Angels Sing — U.S. Army Band", sources: ["https://upload.wikimedia.org/wikipedia/commons/transcoded/4/43/U.S._Army_Band_-_Hark!_The_Herald_Angels_Sing.ogg/U.S._Army_Band_-_Hark!_The_Herald_Angels_Sing.ogg.mp3", "https://upload.wikimedia.org/wikipedia/commons/4/43/U.S._Army_Band_-_Hark!_The_Herald_Angels_Sing.ogg"] },
  { title: "O Tannenbaum — U.S. Army Band", sources: ["https://upload.wikimedia.org/wikipedia/commons/transcoded/b/bc/U.S._Army_Band_-_O_Tannenbaum.ogg/U.S._Army_Band_-_O_Tannenbaum.ogg.mp3", "https://upload.wikimedia.org/wikipedia/commons/b/bc/U.S._Army_Band_-_O_Tannenbaum.ogg"] },
  { title: "Coventry Carol — U.S. Army Band", sources: ["https://upload.wikimedia.org/wikipedia/commons/transcoded/6/66/U.S._Army_Band_-_Coventry_Carol.ogg/U.S._Army_Band_-_Coventry_Carol.ogg.mp3", "https://upload.wikimedia.org/wikipedia/commons/6/66/U.S._Army_Band_-_Coventry_Carol.ogg"] },
  { title: "Lo, How a Rose E'er Blooming — U.S. Army Band", sources: ["https://upload.wikimedia.org/wikipedia/commons/transcoded/c/c9/U.S._Army_Band_-_Lo_How_a_Rose.ogg/U.S._Army_Band_-_Lo_How_a_Rose.ogg.mp3", "https://upload.wikimedia.org/wikipedia/commons/c/c9/U.S._Army_Band_-_Lo_How_a_Rose.ogg"] },
  { title: "Il est né, le divin Enfant — U.S. Army Band", sources: ["https://upload.wikimedia.org/wikipedia/commons/transcoded/6/67/U.S._Army_Band_-_Il_est_ne,_le_divin_Enfant.ogg/U.S._Army_Band_-_Il_est_ne,_le_divin_Enfant.ogg.mp3", "https://upload.wikimedia.org/wikipedia/commons/6/67/U.S._Army_Band_-_Il_est_ne,_le_divin_Enfant.ogg"] },
  { title: "Gesù Bambino — U.S. Army Band", sources: ["https://upload.wikimedia.org/wikipedia/commons/transcoded/7/7c/U.S._Army_Band_-_Ges%C3%B9_Bambino.ogg/U.S._Army_Band_-_Ges%C3%B9_Bambino.ogg.mp3", "https://upload.wikimedia.org/wikipedia/commons/7/7c/U.S._Army_Band_-_Ges%C3%B9_Bambino.ogg"] },
  { title: "This Endris Night — U.S. Army Band", sources: ["https://upload.wikimedia.org/wikipedia/commons/transcoded/1/19/U.S._Army_Band_-_This_Endris_Night.ogg/U.S._Army_Band_-_This_Endris_Night.ogg.mp3", "https://upload.wikimedia.org/wikipedia/commons/1/19/U.S._Army_Band_-_This_Endris_Night.ogg"] },
  { title: "O Holy Night — U.S. Air Force Heritage of America Band", sources: ["https://upload.wikimedia.org/wikipedia/commons/8/87/O_Holy_Night_-_Concert_Band_-_United_States_Air_Force_Heritage_of_America_Band.mp3"] },
];
