/* 앱 설치: 서비스 워커 등록, 실행 상태 판단, '홈 화면에 추가' 안내 */
FC.pwa = (() => {
  const { icon } = FC;
  const DISMISSED = 'fc.install.dismissed';
  const ua = navigator.userAgent;
  const isIOS = /iPad|iPhone|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  const isAndroid = /Android/.test(ua);
  /* 아이폰의 Safari가 아닌 브라우저·앱 안 화면(카카오톡 등) */
  const isOtherIOSBrowser = isIOS && (/CriOS|FxiOS|EdgiOS|KAKAOTALK|NAVER|Instagram|FBAN|FBAV|Line\//.test(ua) || !/Safari/.test(ua));

  const media = window.matchMedia('(display-mode: standalone), (display-mode: fullscreen), (display-mode: minimal-ui)');
  /* navigator.standalone은 아이폰 홈 화면에서 실행했을 때 */
  const isStandalone = () => media.matches || navigator.standalone === true;

  let prompt = null;     // 안드로이드 Chrome이 준 설치 요청
  let installed = false;
  let showSteps = false;
  const dismissed = () => { try { return localStorage.getItem(DISMISSED) === '1'; } catch (e) { return false; } };

  const steps = () => (isOtherIOSBrowser
    ? '<p class="install__steps">이 화면에서는 설치할 수 없어요. <b>Safari</b>에서 이 주소를 열어 주세요.</p>'
    : `<ol class="install__steps">
        <li>Safari의 <b>공유</b> 버튼(네모에서 화살표가 위로)을 눌러요.</li>
        <li><b>홈 화면에 추가</b>를 골라요.</li>
        <li>오른쪽 위 <b>추가</b>를 누르면 끝!</li>
      </ol>`);

  /* banner: 목록 위의 닫을 수 있는 안내. 마이 화면에서는 항상(설치 전이면) 보여줌 */
  function card({ banner = false } = {}) {
    if (installed || isStandalone() || (banner && dismissed())) return '';
    const button = (action) => `<button type="button" class="btn btn--primary" data-action="${action}" data-key="${action}">${icon('plus', 18, 2)}우리 가족 앱 설치하기</button>`;
    let body = '';
    if (prompt) body = button('install');
    else if (isIOS) body = button('install-steps') + (showSteps ? steps() : '');
    else if (isAndroid && !banner) body = '<p class="install__steps">Chrome 메뉴(⋮)에서 <b>홈 화면에 추가</b> 또는 <b>앱 설치</b>를 눌러 주세요.</p>';
    if (!body) return '';
    return `<section class="panel install">
      <div class="install__head">
        <h2>홈 화면에 추가하기</h2>
        ${banner ? `<button type="button" class="icon-btn" data-action="install-close" aria-label="설치 안내 닫기">${icon('close', 20, 2)}</button>` : ''}
      </div>
      ${body}
    </section>`;
  }

  const done = () => {
    if (installed) return;
    installed = true;
    prompt = null;
    FC.app.toast('홈 화면에서 우리 가족 앱을 실행할 수 있어요.');
    FC.app.refresh();
  };

  const actions = {
    async install() {
      const event = prompt;
      if (!event) return;
      prompt = null; // 한 번만 쓸 수 있음
      event.prompt();
      const { outcome } = await event.userChoice;
      if (outcome === 'accepted') done();
      else FC.app.refresh();
    },
    'install-steps': () => { showSteps = !showSteps; FC.app.refresh(); },
    'install-close': () => {
      try { localStorage.setItem(DISMISSED, '1'); } catch (e) { /* 저장 불가 환경 */ }
      FC.app.toast('마이 화면에서 언제든 설치할 수 있어요.');
      FC.app.refresh();
    },
  };

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    prompt = e;
    installed = false;
    FC.app?.refresh();
  });
  window.addEventListener('appinstalled', done);
  media.addEventListener?.('change', () => FC.app?.refresh());

  /* file://로 연 경우에는 서비스 워커를 쓸 수 없음 */
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then((registration) => {
        /* 설치한 앱을 다시 열 때 새 버전 확인 */
        document.addEventListener('visibilitychange', () => {
          if (!document.hidden) registration.update().catch(() => {});
        });
      }).catch((error) => console.error(error));
    });
  }

  return { card, actions, isStandalone, has: (name) => Object.hasOwn(actions, name) };
})();
