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

  /* Supabase 請求加逾時：網路卡住時不要讓畫面一直停在結算／排行榜。 */
  function withTimeout(promise, ms){
    return Promise.race([
      Promise.resolve(promise),
      new Promise(function(_, reject){
        setTimeout(function(){ reject(new Error('Supabase timeout')); }, ms || 8000);
      })
    ]);
  }
  /* 排行榜彈窗的離開按鈕：不管雲端成功失敗，都能關閉或直接回地圖。 */
  function boardActionsHtml(){
    return '<div class="form-actions">'
      + '<button type="button" class="btn gold" id="sbBoardClose">關閉</button>'
      + '<button type="button" class="btn ghost" id="sbBoardToMap">回地圖</button></div>';
  }
  function wireBoardActions(){
    var c = document.getElementById('sbBoardClose');
    if(c) c.addEventListener('click', function(){ if(window.closeModal) closeModal(); });
    var m = document.getElementById('sbBoardToMap');
    if(m) m.addEventListener('click', function(){
      if(window.closeModal) closeModal();
      if(window.closePlace) closePlace();
    });
  }

  /* 本機成績歷史：新版存陣列；舊版若只有單筆物件，讀取時一併相容。 */
  var MY_SCORES_KEY = '100days-my-scores-v1';
  var LEGACY_SCORE_KEYS = [
    '100days-last-score', '100days-my-score', '100days-score',
    'myScore', 'lastScore'
  ];

  function scoreTitle(result){
    var score = Number(result && result.score) || 0;
    if(result && result.win){
      if(score >= 1800) return '傳說密探';
      if(score >= 1500) return '王牌密探';
      return '京城密探';
    }
    if(score >= 800) return '潛入高手';
    if(score >= 400) return '見習密探';
    return '新手密探';
  }
  function outfitSummaryFrom(outfit){
    if(!outfit || !window.OUTFIT_CATS) return '';
    var parts = [];
    window.OUTFIT_CATS.forEach(function(cat){
      var opt = (cat.options || []).filter(function(o){
        return o.id === outfit[cat.key];
      })[0];
      if(opt && !(cat.key === 'acc' && opt.id === 'none')) parts.push(opt.name);
    });
    return parts.join('＋');
  }
  function normalizeScore(raw){
    if(!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    var at = raw.at || raw.created_at || raw.date || raw.time || raw.timestamp || null;
    var outfit = (raw.outfit && typeof raw.outfit === 'object') ? raw.outfit : {};
    var summary = raw.summary || raw.outfit_summary || outfitSummaryFrom(outfit);
    var rec = {
      nick: String(raw.nick || raw.nickname || '無名密探'),
      score: Number(raw.score) || 0,
      cake: Number(raw.cake) || 0,
      cert: Number(raw.cert) || 0,
      life: Number(raw.life) || 0,
      timeLeft: Number(raw.timeLeft != null ? raw.timeLeft : raw.time_left) || 0,
      win: !!raw.win,
      outfit: outfit,
      summary: String(summary || ''),
      at: at ? new Date(at).toISOString() : null
    };
    if(rec.at && isNaN(new Date(rec.at).getTime())) rec.at = null;
    rec.title = String(raw.title || scoreTitle(rec));
    return rec;
  }
  function readStoredScores(key){
    try {
      var raw = window.localStorage.getItem(key);
      if(!raw) return [];
      var parsed = JSON.parse(raw);
      var list = Array.isArray(parsed) ? parsed : [parsed];
      return list.map(normalizeScore).filter(Boolean);
    } catch(e){
      console.warn('[成績紀錄] 讀取本機成績失敗', e);
      return [];
    }
  }
  function readMyScores(){
    var all = readStoredScores(MY_SCORES_KEY);
    LEGACY_SCORE_KEYS.forEach(function(key){
      all = all.concat(readStoredScores(key));
    });
    var seen = {};
    return all.filter(function(rec){
      var id = [rec.at || '', rec.nick, rec.score, rec.cake, rec.cert].join('|');
      if(seen[id]) return false;
      seen[id] = 1;
      return true;
    }).sort(function(a, b){
      return (new Date(b.at || 0).getTime() || 0)
           - (new Date(a.at || 0).getTime() || 0);
    });
  }
  function saveMyScore(result){
    var rec = normalizeScore(Object.assign({}, result, {
      at: result.at || new Date().toISOString(),
      title: result.title || scoreTitle(result)
    }));
    if(!rec) return null;
    try {
      var history = [rec].concat(readMyScores().filter(function(old){
        return !(old.at === rec.at && old.nick === rec.nick
              && old.score === rec.score && old.cake === rec.cake
              && old.cert === rec.cert);
      })).slice(0, 50);
      window.localStorage.setItem(MY_SCORES_KEY, JSON.stringify(history));
      /* 同步保留舊版單筆格式，之後若回舊版也讀得到最近一次成績。 */
      window.localStorage.setItem('100days-last-score', JSON.stringify(rec));
    } catch(e){
      console.warn('[成績紀錄] 保存本機成績失敗', e);
      toast('成績沒存進這台裝置的紀錄。', true);
    }
    return rec;
  }
  function formatScoreDate(at){
    if(!at) return '時間未記錄';
    var d = new Date(at);
    if(isNaN(d.getTime())) return '時間未記錄';
    function pad(n){ return String(n).padStart(2, '0'); }
    return d.getFullYear() + '/' + pad(d.getMonth() + 1) + '/' + pad(d.getDate())
      + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }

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
        }).catch(function(e){ console.warn('[Supabase] 讀留言失敗', e); });
    },

    /* 遊戲結束：存成績 + 綁成績圖/排行榜按鈕（按鈕由 index.html 結算彈窗提供） */
    onGameEnd: function(st, win){
      var outfitCopy = {};
      try { outfitCopy = JSON.parse(JSON.stringify(window.outfit || {})); } catch(e){}
      var summary = window.outfitSummary ? outfitSummary() : '';
      var result = { nick: st.nick, score: st.score, cake: st.cake, cert: st.cert,
                     life: Math.max(st.life,0), timeLeft: Math.max(Math.ceil(st.time),0),
                     win: !!win, outfit: outfitCopy, summary: summary,
                     at: new Date().toISOString() };
      result.title = scoreTitle(result);
      /* 不管 Supabase 有沒有接上，都先存進這台裝置的歷次成績。 */
      saveMyScore(result);
      SB._lastResult = result;

      var cardBtn = document.getElementById('sbScoreCard');
      if(cardBtn) cardBtn.addEventListener('click', function(){
        try { SB.downloadScoreCard(result); }
        catch(e){ console.warn(e); toast('成績圖產生失敗，可以先關閉結算。', true); }
      });
      var boardBtn = document.getElementById('sbLeaderboard');
      if(boardBtn) boardBtn.addEventListener('click', function(){
        try { SB.showLeaderboard(); }
        catch(e){ console.warn(e); toast('排行榜開啟失敗，可以先關閉結算。', true); }
      });

      if(!sb) return;
      withTimeout(sb.from('scores').insert({
        nickname: String(st.nick || '無名密探').slice(0,12),
        score: st.score, cake: st.cake, cert: st.cert,
        life: result.life, time_left: result.timeLeft, win: !!win,
        outfit: outfitCopy, outfit_summary: summary.slice(0,80)
      })).then(function(r){
        if(r.error){ console.warn('[Supabase] 成績保存失敗', r.error); toast('成績沒存到雲端。', true); }
        else toast('成績已存進排行榜！');
      }).catch(function(e){
        console.warn('[Supabase] 成績保存失敗', e);
        toast('成績沒存到雲端，可以先關閉結算。', true);
      });
    },

    showLeaderboard: function(){
      /* 先開彈窗給回饋並放離開按鈕：請求慢、失敗或逾時都不會卡住畫面。 */
      if(window.openModal){
        openModal('密探排行榜',
          '<p style="text-align:center;line-height:1.9">'
          + (sb ? '排行榜讀取中…' : '尚未接 Supabase，沒有雲端排行榜。')
          + '</p>' + boardActionsHtml());
        wireBoardActions();
      }
      if(!sb){ toast('尚未接 Supabase，沒有雲端排行榜。', true); return; }
      withTimeout(sb.from('scores').select('nickname,score,cake,cert,win,outfit_summary,created_at')
        .order('score', { ascending:false }).limit(20))
        .then(function(r){
          if(r.error) throw r.error;
          var rows = (r.data || []).map(function(s, i){
            return '<li><b>'+(i+1)+'. '+escapeHtml(s.nickname)+'</b> — '+s.score+' 分'
              + (s.win ? ' 🏆' : '')
              + '<br><small>'+escapeHtml(scoreTitle(s))
              + (s.outfit_summary ? '｜'+escapeHtml(s.outfit_summary) : '')
              + '</small></li>';
          }).join('');
          if(window.openModal){
            openModal('密探排行榜',
              '<ol style="text-align:left;line-height:1.9">'
              + (rows || '<li>還沒有成績，來當第一名！</li>') + '</ol>'
              + boardActionsHtml());
            wireBoardActions();
          }
        })
        .catch(function(e){
          console.warn('[Supabase] 排行榜讀取失敗', e);
          toast('排行榜讀取失敗。', true);
          if(window.openModal){
            openModal('密探排行榜',
              '<p style="text-align:center;line-height:1.9">排行榜讀取失敗，'
              + '可能是網路或 Supabase 設定問題。<br>成績結算不受影響，可以先關閉或回地圖。</p>'
              + boardActionsHtml());
            wireBoardActions();
          }
        });
    },

    showMyScores: function(){
      var records = readMyScores();
      var rows = records.map(function(rec){
        return '<li style="margin-bottom:14px"><b>'+escapeHtml(rec.nick)+'</b>'
          + '｜'+escapeHtml(rec.title)+'｜<b>'+rec.score+' 分</b>'
          + (rec.win ? ' 🏆' : '')
          + '<br><small>'+escapeHtml(formatScoreDate(rec.at))
          + '｜蛋糕炸彈 '+rec.cake+' 個｜身分保證書 '+rec.cert+' 張'
          + '｜生命 '+rec.life+'｜剩餘時間 '+rec.timeLeft+' 秒</small>'
          + (rec.summary
              ? '<br><small>造型：'+escapeHtml(rec.summary)+'</small>' : '')
          + '</li>';
      }).join('');
      if(window.openModal){
        openModal('我的成績紀錄',
          (rows
            ? '<ol style="text-align:left;line-height:1.8;padding-left:24px">'
              + rows + '</ol>'
            : '<p style="text-align:center;line-height:1.9">'
              + '這台裝置還沒有成績紀錄。<br>完成一次喜園任務後，成績會保存在這裡。</p>')
          + boardActionsHtml());
        wireBoardActions();
      } else {
        toast('成績紀錄開啟失敗，可以先繼續任務。', true);
      }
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
      ctx.font = '36px serif';
      ctx.fillText((result.title || scoreTitle(result))
        + (result.summary ? '｜' + result.summary : ''), 540, 1020);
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
