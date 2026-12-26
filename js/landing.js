/* Jungle Survival landing behaviour: nav, reveal, counters, live leaderboard. */
(function () {
  'use strict';
  var reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  var nav = document.querySelector('.nav');
  function onScroll() { nav.classList.toggle('scrolled', window.scrollY > 40); }
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  /* reveal on scroll */
  var revealEls = document.querySelectorAll('.reveal');
  if (reduced || !('IntersectionObserver' in window)) {
    revealEls.forEach(function (el) { el.classList.add('in'); });
  } else {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); }
      });
    }, { threshold: 0.12 });
    revealEls.forEach(function (el) { io.observe(el); });
  }

  /* animated counters */
  document.querySelectorAll('[data-count]').forEach(function (el) {
    var target = parseInt(el.getAttribute('data-count'), 10) || 0;
    if (reduced || target === 0) { el.textContent = target; return; }
    var start = null;
    function step(ts) {
      if (!start) start = ts;
      var t = Math.min((ts - start) / 1100, 1);
      el.textContent = Math.round(target * (1 - Math.pow(1 - t, 3)));
      if (t < 1) requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
  });

  /* leaderboard */
  var list = document.getElementById('lbList');
  var foot = document.getElementById('lbFoot');
  var tabs = document.querySelectorAll('.lb-tab');
  var range = 'all';

  function load() {
    list.innerHTML = '<li class="lb-empty">Reading the jungle…</li>';
    window.JungleLeaderboard.fetchScores(range, 50).then(function (data) {
      list.innerHTML = window.JungleLeaderboard.renderRows(data.scores);
      foot.textContent = data.total === 0
        ? 'No scores yet — the board is wide open.'
        : data.total + (data.total === 1 ? ' run' : ' runs') + (range === 'today' ? ' today' : ' all time') + ' · live scores from real players.';
    }).catch(function () {
      list.innerHTML = '<li class="lb-empty">The leaderboard is unreachable right now. The jungle is still open.</li>';
      foot.textContent = 'Could not load scores. Try refresh.';
    });
  }
  tabs.forEach(function (tab) {
    tab.addEventListener('click', function () {
      tabs.forEach(function (t) { t.classList.remove('is-active'); t.setAttribute('aria-selected', 'false'); });
      tab.classList.add('is-active');
      tab.setAttribute('aria-selected', 'true');
      range = tab.getAttribute('data-range');
      load();
    });
  });
  document.getElementById('lbRefresh').addEventListener('click', load);
  load();
})();
