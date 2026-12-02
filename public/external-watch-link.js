// Integrate the external viewer with the existing Scoring Heroes match UI.
(()=>{
 const link=key=>'<a class="btn sm" href="/watch'+(key?'?matchId='+encodeURIComponent(key):'')+'" style="margin-top:10px">'+({te:'మ్యాచ్ వీడియో చూడండి',hi:'मैच वीडियो देखें'}[typeof S!=='undefined'&&S.settings?.lang]||'Watch match video')+'</a>';
 if(window.XV?.streamhub){const original=window.XV.streamhub;window.XV.streamhub=function(){return link('')+original.apply(this,arguments)}}
 if(typeof window.streamCard==='function'){const original=window.streamCard;window.streamCard=function(key){return original.apply(this,arguments)+link(String(key||''))}}
})();
