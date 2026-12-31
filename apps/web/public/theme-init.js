(function () {
  try {
    var mode = localStorage.getItem('ogun-theme') || 'system';
    var prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    var isDark = mode === 'dark' || (mode === 'system' && prefersDark);
    document.documentElement.classList.toggle('dark', isDark);
    document.documentElement.dataset.theme = mode;

    var pref = localStorage.getItem('ogun-locale') || 'system';
    var raw =
      pref !== 'system'
        ? pref
        : (navigator.languages && navigator.languages[0]) || navigator.language || 'en';
    var lower = String(raw).toLowerCase();
    var base = lower.split(/[-_]/)[0];
    var isRtl = base === 'ar' || base === 'ur' || base === 'fa';
    document.documentElement.dir = isRtl ? 'rtl' : 'ltr';
    if (pref !== 'system') {
      document.documentElement.lang = pref;
    }
  } catch (_) {}
})();
