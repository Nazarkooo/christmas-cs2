// Default soundtrack: real Christmas recordings that are in the public domain
// (U.S. Army Band "Pershing's Own" chorus and U.S. Air Force Heritage of America Band; works of the U.S. Government),
// streamed from Wikimedia Commons. MP3 transcode first (Safari), original Ogg as fallback.
// Admins can replace them with their own licensed tracks in Admin → Settings.
export type Track = { title: string; sources: string[] };

// The default soundtrack is now only "Щедрик" (synthesized in components/fx/music.tsx).
export const DEFAULT_TRACKS: Track[] = [];
