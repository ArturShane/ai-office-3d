/* Демо-страница с виджетом: подключает chat-widget.js с токеном установки */
  fetch('/api/widget/config').then(function (r) { return r.json(); }).then(function (d) {
    if (!d || !d.token) return;
    var s = document.createElement('script');
    s.src = '/chat-widget.js';
    s.setAttribute('data-token', d.token);
    document.body.appendChild(s);
  }).catch(function () {});
