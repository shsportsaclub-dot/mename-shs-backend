import {fixture,ids} from './studio-avatar-ids.mjs';
const ready=new Set(ids);
export function hasStudioAvatar(playerId,matchId){return matchId===fixture&&ready.has(playerId);}
export function avatarPath(playerId,matchId){
 return hasStudioAvatar(playerId,matchId)
  ? '/sh-match-centre/api/player-avatar/'+encodeURIComponent(playerId)+'.svg'
  : '/sh-match-centre/api/player-avatar/sh-placeholder.svg';
}
