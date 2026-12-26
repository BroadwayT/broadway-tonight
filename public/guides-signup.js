(function () {
  var form = document.querySelector('form.signup');
  if (!form) return;
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    if (form.dataset.busy === '1') return;
    var msg = form.querySelector('.msg');
    var btn = form.querySelector('button[type=submit]');
    var emailInput = form.querySelector('input[name=email]');
    var show = function (text, err) {
      if (!msg) return;
      msg.hidden = false;
      msg.textContent = text;
      msg.classList.toggle('err', !!err);
    };
    form.dataset.busy = '1';
    if (btn) btn.disabled = true;
    var params = new URLSearchParams(location.search);
    fetch('/api/subscribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: emailInput ? emailInput.value : '',
        hp_field: form.hp_field ? form.hp_field.value : '',
        source: location.pathname || '/',
        utm_source: params.get('utm_source') || '',
        utm_medium: params.get('utm_medium') || '',
        utm_campaign: params.get('utm_campaign') || ''
      })
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (b) {
        show(b.message || (r.ok ? "You're in. Watch for the picks Thursday." : 'Something went wrong. Try again.'), !r.ok);
        if (r.ok) {
          var row = form.querySelector('.signup-row'); if (row) row.remove();
          var hp = form.querySelector('.hp'); if (hp) hp.remove();
          var fine = form.querySelector('.fine'); if (fine) fine.remove();
        } else if (btn) btn.disabled = false;
      });
    }).catch(function () {
      show('Something went wrong. Try again.', true);
      if (btn) btn.disabled = false;
    }).then(function () {
      form.dataset.busy = '';
    });
  });
})();
