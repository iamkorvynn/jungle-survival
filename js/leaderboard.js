/* Jungle Survival leaderboard client — shared by landing page and game.
   Backend: Cloudflare Worker + KV. Score computed server-side. */
(function () {
  'use strict';
  var API = 'https://jungle-survival-scores.quadcampus.workers.dev/scores';

  function fetchScores(range, limit) {
    return fetch(API + '?range=' + (range === 'today' ? 'today' : 'all') + '&limit=' + (limit || 50), {
      headers: { 'Accept': 'application/json' }
    }).then(function (r) {
      if (!r.ok) throw new Error('leaderboard unavailable');
      return r.json();
    });
  }

  function submitScore(payload) {
    return fetch(API, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    }).then(function (r) {
      return r.json().then(function (data) {
        if (!r.ok) throw new Error(data.error || 'could not submit score');
        return data;
      });
    });
  }

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function medal(i) { return i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : String(i + 1); }

  function fmtTime(sec) {
    var m = Math.floor(sec / 60), s = sec % 60;
    return m + ':' + (s < 10 ? '0' : '') + s;
  }

  function renderRows(scores, highlightId) {
    if (!scores.length) {
      return '<li class="lb-empty">No survivors yet. Be the first name on this board.</li>';
    }
    return scores.map(function (s, i) {
      var cls = 'lb-row' + (i < 3 ? ' lb-top' : '') + (highlightId && s.id === highlightId ? ' lb-you' : '');
      return '<li class="' + cls + '">' +
        '<span class="lb-rank">' + medal(i) + '</span>' +
        '<span class="lb-name">' + esc(s.player_name) + (s.won ? ' <span class="lb-won" title="Survived all 3 days">🏆</span>' : '') + '</span>' +
        '<span class="lb-meta">' + s.days_survived + (s.days_survived === 1 ? ' day' : ' days') + ' · ' + fmtTime(s.survived_seconds) +
        (s.difficulty && s.difficulty !== 'normal' ? ' · ' + esc(s.difficulty) : '') + '</span>' +
        '<span class="lb-score">' + Number(s.score).toLocaleString('en-IN') + '</span>' +
        '</li>';
    }).join('');
  }

  window.JungleLeaderboard = {
    fetchScores: fetchScores,
    submitScore: submitScore,
    renderRows: renderRows,
    scoreFor: function (days, seconds, won, difficulty) {
      var mult = difficulty === 'easy' ? 0.8 : difficulty === 'hard' ? 1.5 : 1;
      return Math.round((days * 1000 + Math.floor(seconds) + (won ? 5000 : 0)) * mult);
    }
  };
})();
