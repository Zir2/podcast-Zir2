/** Verkleinertes Folgen-Cover vom eigenen Server (server/covers.ts). */
export const coverUrl = (episode: number, width: 192 | 640 | 1200) => `/api/cover/${episode}?w=${width}`;
