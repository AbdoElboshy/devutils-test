// Run before styles and React to honor the saved light/dark preference on first paint.
(function () {
  var preference = 'system';
  try {
    var stored = JSON.parse(localStorage.getItem('du:theme'));
    if (stored === 'light' || stored === 'dark' || stored === 'system') preference = stored;
  } catch (_) { /* unavailable or malformed storage: use system */ }
  var dark = preference === 'dark' || (preference === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.classList.toggle('dark', dark);
}());
