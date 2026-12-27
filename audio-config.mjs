// Read only the bot process environment. Unknown values leave the feature off.
export const playbackEnabled=()=>process.env.MUSIC_PLAYBACK_ENABLED==='true'
export const youtubeEnabled=()=>process.env.YOUTUBE_MUSIC_ENABLED==='true'
export const publicSearchEnabled=()=>process.env.PUBLIC_MUSIC_SEARCH!=='false'
export function audioFeatures(){
 return {playback:playbackEnabled(),youtube:youtubeEnabled(),publicSearch:publicSearchEnabled()}
}
