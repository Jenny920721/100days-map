/* Supabase 串接層：典當舖/京城日報留言、喜園成績+排行榜+成績圖
   未填 supabase-config.js 時自動停用，網站維持原本本機保存行為。 */
(function(){
  var cfg = window.SUPABASE_CONFIG || {};
  var enabled = cfg.SUPABASE_URL && cfg.SUPABASE_URL.indexOf('YOUR_') !== 0
             && cfg.SUPABASE_ANON_KEY && cfg.SUPABASE_ANON_KEY.indexOf('YOUR_') !== 0
             && window.supabase && window.supabase.createClient;
  var sb = enabled ? window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY) : null;
  if(!enabled) console.info('[Supabase] 尚未設定 supabase-config.js，留言/成績只存本機。');

  function sha256(text){
    if(!text) return Promise.resolve(null);
    return crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)).then(function(buf){
      return Array.from(new Uint8Array(buf)).map(function(b){return b.toString(16).padStart(2,'0')}).join('');
    });
  }
  function toast(t, err){ if(window.showToast) showToast(t, !!err); }

  var SB = {
    enabled: !!enabled,

    /* 新增留言：board='pawn'|'newspaper'，password 可留空 */
    addMessage: function(board, nickname, content, password){
      if(!sb) return Promise.resolve(null);
      return sha256(password || '').then(function(hash){
        return sb.from('messages').insert({
          board: board,
          nickname: String(nickname || '無名密探').slice(0,12),
          content: String(content || '').slice(0,40),
          password_hash: hash
        }).select('id').single();
      }).then(function(r){
        if(r.error){ console.warn('[Supabase] 留言失敗', r.error); toast('留言沒存到雲端，只留在這台裝置。', true); return null; }
        return r.data.id;
      }).catch(function(e){ console.warn(e); return null; });
    },

    deleteMessage: function(id, password){
      if(!sb || !id) return Promise.resolve(false);
      return sha256(password || '').then(function(hash){
        return sb.rpc('delete_message', { p_id: id, p_password_hash: hash });
      }).then(function(r){ return !r.error && r.data === true; })
        .catch(function(){ return false; });
    },

    reportMessage: function(id){
      if(!sb || !id) return Promise.resolve(false);
      return sb.rpc('report_message', { p_id: id })
        .then(function(r){ return !r.error && r.data === true; })
        .catch(function(){ return false; });
    },

    /* 載入雲端留言，併進網站既有陣列（pawnTags / newsNotes）最前面 */
    loadMessages: function(){
      if(!sb) return;
      sb.from('messages').select('id,board,nickname,content,created_at')
        .order('created_at', { ascending:false }).limit(200)
        .then(function(r){
          if(r.error){ console.warn('[Supabase] 讀留言失敗', r.error); return; }
          var pawn = [], news = [];
          (r.data || []).forEach(function(m){
            var d = new Date(m.created_at);
            var date = d.getFullYear()+'.'+String(d.getMonth()+1).padStart(2,'0')+'.'+String(d.getDate()).padStart(2,'0');
            if(m.board === 'pawn') pawn.push({ who:m.nickname, text:m.content, pwh:'', mine:false, sbId:m.id });
            else news.push([m.nickname, m.content, date, m.id]);
          });
          if(window.pawnTags && pawn.length){
            var seen = {};
            pawnTags.forEach(function(t){ if(t.sbId) seen[t.sbId]=1; });
            window.pawnTags = pawn.filter(function(t){return !seen[t.sbId]}).concat(pawnTags);
          }
          if(window.newsNotes && news.length){
            var seen2 = {};
            newsNotes.forEach(function(t){ if(t[3]) seen2[t[3]]=1; });
            window.newsNotes = news.filter(function(t){return !seen2[t[3]]}).concat(newsNotes);
          }
        });
    },

    /* 遊戲結束：存成績 + 綁成績圖/排行榜按鈕（按鈕由 index.html 結算彈窗提供） */
    onGameEnd: function(st, win){
      var outfitCopy = {};
      try { outfitCopy = JSON.parse(JSON.stringify(window.outfit || {})); } catch(e){}
      var summary = window.outfitSummary ? outfitSummary() : '';
      var result = { nick: st.nick, score: st.score, cake: st.cake, cert: st.cert,
                     life: Math.max(st.life,0), timeLeft: Math.max(Math.ceil(st.time),0),
                     win: !!win, outfit: outfitCopy, summary: summary };
      SB._lastResult = result;

      var cardBtn = document.getElementById('sbScoreCard');
      if(cardBtn) cardBtn.addEventListener('click', function(){ SB.downloadScoreCard(result); });
      var boardBtn = document.getElementById('sbLeaderboard');
      if(boardBtn) boardBtn.addEventListener('click', function(){ SB.showLeaderboard(); });

      if(!sb) return;
      sb.from('scores').insert({
        nickname: String(st.nick || '無名密探').slice(0,12),
        score: st.score, cake: st.cake, cert: st.cert,
        life: result.life, time_left: result.timeLeft, win: !!win,
        outfit: outfitCopy, outfit_summary: summary.slice(0,80)
      }).then(function(r){
        if(r.error){ console.warn('[Supabase] 成績保存失敗', r.error); toast('成績沒存到雲端。', true); }
        else toast('成績已存進排行榜！');
      });
    },

    showLeaderboard: function(){
      if(!sb){ toast('尚未接 Supabase，沒有雲端排行榜。', true); return; }
      sb.from('scores').select('nickname,score,cake,cert,win,outfit_summary,created_at')
        .order('score', { ascending:false }).limit(20)
        .then(function(r){
          if(r.error){ toast('排行榜讀取失敗。', true); return; }
          var rows = (r.data || []).map(function(s, i){
            return '<li><b>'+(i+1)+'. '+escapeHtml(s.nickname)+'</b> — '+s.score+' 分'
              + (s.win ? ' 🏆' : '')
              + '<br><small>'+escapeHtml(s.outfit_summary || '')+'</small></li>';
          }).join('');
          if(window.openModal) openModal('密探排行榜',
            '<ol style="text-align:left;line-height:1.9">'+(rows || '<li>還沒有成績，來當第一名！</li>')+'</ol>');
        });
    },

    /* 成績圖 1080×1350：造型像素圖 + 暱稱/稱號/統計 */
    downloadScoreCard: function(result){
      result = result || SB._lastResult;
      if(!result) return;
      var cv = document.createElement('canvas'); cv.width = 1080; cv.height = 1350;
      var ctx = cv.getContext('2d');
      ctx.fillStyle = '#17263d'; ctx.fillRect(0,0,1080,1350);
      ctx.fillStyle = '#f3e7cf'; ctx.fillRect(60,60,960,1230);
      ctx.strokeStyle = '#7A1F1F'; ctx.lineWidth = 6; ctx.strokeRect(84,84,912,1182);
      ctx.fillStyle = '#3a2a18'; ctx.textAlign = 'center';
      ctx.font = 'bold 64px serif'; ctx.fillText('百日謊言・喜園任務', 540, 190);
      ctx.font = 'bold 52px serif';
      ctx.fillText(result.win ? '任務成功！' : '任務結束', 540, 270);
      /* 造型：用網站共用的 outfitRects() 像素規格 */
      if(window.outfitRects){
        var cell = 26, ox = 540 - 8*cell, oy = 330;
        outfitRects().forEach(function(q){
          if(q[0] === 'stroke'){
            ctx.strokeStyle = q[5]; ctx.lineWidth = 4;
            ctx.strokeRect(ox + q[1]*cell, oy + q[2]*cell, q[3]*cell, q[4]*cell);
          } else {
            ctx.fillStyle = q[4];
            ctx.fillRect(ox + q[0]*cell, oy + q[1]*cell, q[2]*cell, q[3]*cell);
          }
        });
      }
      ctx.fillStyle = '#3a2a18';
      ctx.font = 'bold 56px serif'; ctx.fillText(result.nick + ' 密探', 540, 960);
      ctx.font = '36px serif'; ctx.fillText(result.summary || '', 540, 1020);
      ctx.font = '42px serif';
      ctx.fillText('蛋糕炸彈 ' + result.cake + ' 個　身分保證書 ' + result.cert + ' 張', 540, 1100);
      ctx.fillText('生命 ' + result.life + '　剩餘時間 ' + result.timeLeft + ' 秒', 540, 1160);
      ctx.font = 'bold 72px serif'; ctx.fillStyle = '#7A1F1F';
      ctx.fillText(result.score + ' 分', 540, 1250);
      var a = document.createElement('a');
      a.download = '100days-score.png';
      a.href = cv.toDataURL('image/png');
      a.click();
      toast('成績圖下載好了，長按也可以保存。');
    }
  };

  function escapeHtml(s){
    return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){
      return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];
    });
  }

  window.SB = SB;
  if(document.readyState === 'loading')
    document.addEventListener('DOMContentLoaded', SB.loadMessages);
  else SB.loadMessages();
})();
