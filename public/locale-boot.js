(function () {
  try {
    var stored = localStorage.getItem('wipe.locale');
    var lang = stored === 'he' || stored === 'en' ? stored : '';
    if (!lang) {
      var code = (navigator.language || '').toLowerCase();
      lang =
        code === 'he' ||
        code === 'iw' ||
        code.indexOf('he-') === 0 ||
        code.indexOf('iw-') === 0
          ? 'he'
          : 'en';
    }
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'he' ? 'rtl' : 'ltr';
  } catch (error) {
    // The app sets lang and dir again after it reads the saved choice.
  }
})();
