// Väljer vilket quiz TV-sidan laddar (körs före host.js).
//   host.html                 → questions.js (nyårsquizet)
//   host.html?quiz=utkast     → utkast.js
//   host.html?quiz=local      → förhandsvisning från editorn (samma webbläsare)
//   host.html?quiz=<namn>     → quizzes/<namn>.json i GitHub-repot (sparat från editorn)
(function () {
  var REPO = window.QUIZ_REPO = { owner: 'jojjen-katedral', repo: 'quiz', branch: 'main' };
  var p = new URLSearchParams(location.search).get('quiz') || '';
  var v = document.currentScript && document.currentScript.src.split('?v=')[1] || '';
  function script(src) { document.write('<script src="' + src + (v ? '?v=' + v : '') + '"><\/script>'); }
  function get(url, headers) {
    try {
      var x = new XMLHttpRequest(); x.open('GET', url, false);
      for (var k in headers || {}) x.setRequestHeader(k, headers[k]);
      x.send(); return x.status === 200 ? x.responseText : null;
    } catch (e) { return null; }
  }
  function use(text, key) {
    var q = JSON.parse(text);
    if (!q.storeKey) q.storeKey = key;
    window.QUIZ = q; window.QUIZ_SLUG = key;
  }
  if (!p) return script('questions.js');
  if (p === 'utkast') return script('utkast.js');
  if (p === 'local') {
    try { return use(localStorage.getItem('quizEditor:preview'), 'local'); }
    catch (e) { alert('Ingen förhandsvisning från editorn hittades.'); return script('questions.js'); }
  }
  var slug = p.replace(/[^a-z0-9_-]/gi, '');
  // GitHub-API:t ger den senaste versionen direkt; GitHub Pages kan ligga någon minut efter.
  var txt = get('https://api.github.com/repos/' + REPO.owner + '/' + REPO.repo + '/contents/quizzes/' + slug + '.json?ref=' + REPO.branch,
    { Accept: 'application/vnd.github.raw+json' }) || get('quizzes/' + slug + '.json?t=' + Date.now());
  try {
    if (txt) { use(txt, slug); try { localStorage.setItem('quizCache:' + slug, txt); } catch (e) { } return; }
    var c = localStorage.getItem('quizCache:' + slug);
    if (c) { use(c, slug); return; }
  } catch (e) { alert('Quizet "' + slug + '" kunde inte läsas: ' + e.message); }
  alert('Hittade inte quizet "' + slug + '". Nyårsquizet laddas i stället.');
  script('questions.js');
})();
