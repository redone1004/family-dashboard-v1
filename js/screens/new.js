/* 부탁 등록 + 거절된 부탁 수정(재요청) */
(() => {
  const { store, ui, icon, esc } = FC;
  const PRIORITIES = ['긴급', '보통', '낮음'];
  const MAX_PHOTOS = 3;

  const section = (title, body, required) => `
    <section class="panel form-section">
      <div class="form-section__head"><h2>${title}</h2>${required ? '<span class="required">필수</span>' : '<span class="hint">선택</span>'}</div>
      ${body}
    </section>`;

  const chips = (values, selected, action, label) => `<div class="wrap" role="radiogroup" aria-label="${label}">${values.map((v) =>
    ui.FilterChip({ label: v, selected: v === selected, action, role: 'radio' })).join('')}</div>`;

  const submitBar = (f, editing) => {
    const r = store.formRequirements(f);
    const above = `<div class="submit-status">
      ${ui.ProgressBar({ done: r.done, total: r.total, label: `입력 ${r.done}/${r.total}` })}
      ${r.ready ? '' : `<div class="submit-status__missing">남은 항목: ${r.missing.join(', ')}</div>`}
    </div>`;
    const label = editing ? '다시 부탁하기' : '부탁하기';
    const row = store.state.busy
      ? '<button type="button" class="btn" disabled>보내는 중…</button>'
      : !f.photos
        ? '<button type="button" class="btn" disabled>사진을 불러오는 중…</button>'
        : r.ready
        ? `<button type="button" class="btn btn--primary" data-action="send" data-key="send">${icon(editing ? 'send' : 'plus', 20, 2)}${label}</button>`
        : `<button type="button" class="btn" disabled>${icon('lock', 20, 2)}빈 칸을 채워 주세요</button>`;
    return ui.BottomCtaBar({ above, row });
  };

  const photoShots = (f) => (f.photos
    ? `<div class="shots">
            ${f.photos.map((src, i) => `<div class="shot"><img src="${esc(src)}" alt="사진 ${i + 1}">
              <button type="button" class="shot__remove" data-action="removePhoto" data-value="${i}" aria-label="사진 ${i + 1} 삭제"><span>${icon('close', 16, 2)}</span></button></div>`).join('')}
            ${f.photos.length < MAX_PHOTOS ? `<div class="shot"><button type="button" class="shot__add" data-action="pick" data-key="pick-site">${icon('camera', 26)}<span>사진 추가 (${f.photos.length}/${MAX_PHOTOS})</span></button></div>` : ''}
          </div>
          <input type="file" id="pick-site" data-field="photos" accept="image/*" hidden>`
    : '<p class="hint">사진을 불러오는 중…</p>');

  const view = (f, id) => {
    const item = id && store.find(id);
    const title = id ? '수정해서 다시 부탁' : '부탁하기';
    return `
      <header class="header">
        <a class="icon-btn" href="${id ? `#/issue/${id}` : '#/list'}" aria-label="닫기">${icon('close')}</a>
        <h1 class="header__title header__title--center" tabindex="-1">${title}</h1>
        <span class="icon-btn" aria-hidden="true"></span>
      </header>
      <div class="body body--form">
        <div class="new-hero">${FC.mascot('chiikawa', 56)}<p>${id ? `거절 사유: ${esc(item.declineReason || '-')}` : '누구에게 뭘 부탁할까요?'}</p></div>
        ${section('기본 정보', `
          ${ui.TextField({ id: 'title', label: '제목', value: f.title, attrs: 'maxlength="100"' })}
          ${ui.TextField({ id: 'who', label: '요청자', value: f.who, attrs: 'maxlength="50"' })}
          ${ui.TextField({ id: 'due', label: '처리 기한', type: 'date', value: f.due })}`, true)}
        ${section('받는 사람', chips(FC.TRADES, f.trade, 'trade', '받는 사람'), true)}
        ${section('급한 정도', chips(PRIORITIES, f.priority, 'priority', '급한 정도'), true)}
        ${section('부탁 내용', ui.TextField({ id: 'desc', label: '부탁 내용', hideLabel: true, multiline: true, value: f.desc, attrs: 'maxlength="1000"' }), true)}
        ${section('사진', `<div data-slot="photos">${photoShots(f)}</div>`)}
      </div>
      <div data-slot="submit">${submitBar(f, !!id)}</div>`;
  };

  const onInput = async (f, el, { root, rerender }, editing) => {
    if (el.type === 'file') {
      const file = el.files[0];
      if (!file) return;
      try {
        const src = await FC.image.shrink(file);
        if (f.photos.length < MAX_PHOTOS) f.photos.push(src);
        rerender();
      } catch (e) {
        FC.app.toast('이 이미지는 열 수 없어요. JPG나 PNG를 선택해 주세요.');
      }
      return;
    }
    f[el.dataset.field] = el.value;
    root.querySelector('[data-slot="submit"]').innerHTML = submitBar(f, editing);
  };

  const actions = (form, send) => ({
    trade(el, { id }) { form(id).trade = el.dataset.value; },
    priority(el, { id }) { form(id).priority = el.dataset.value; },
    pick(el, { root }) { root.querySelector('#pick-site').click(); return false; },
    removePhoto(el, { id }) { form(id).photos.splice(Number(el.dataset.value), 1); },
    send(el, context) { send(context); return false; },
  });

  FC.screens.new = {
    title: '부탁하기',
    view: () => view(store.getForm()),
    onInput: (el, ctx) => onInput(store.getForm(), el, ctx, false),
    actions: actions(store.getForm, (context) => {
      FC.app.save(() => store.createIssue(), context, (id) => FC.app.go(`#/issue/${id}`, { replace: true }));
    }),
  };

  const loading = new Set();
  FC.screens.edit = {
    title: '수정해서 다시 부탁',
    view: (id) => view(store.getEdit(id), id),
    onInput: (el, ctx) => onInput(store.getEdit(ctx.id), el, ctx, true),
    actions: actions(store.getEdit, (context) => {
      FC.app.save(() => store.resubmit(context.id, MAX_PHOTOS), context, (ok) => {
        FC.app.toast(ok ? '다시 부탁했어요! 받는 사람에게 알림이 가요.' : '이미 상태가 바뀐 부탁이에요.');
        FC.app.go(`#/issue/${context.id}`, { replace: true });
      });
    }),
    /* 기존 사진은 도착하면 사진·버튼 영역만 갱신 (입력 중인 글자 유지) */
    mount(root, id) {
      if (store.getEdit(id).photos || loading.has(id)) return;
      loading.add(id);
      store.loadEditPhotos(id)
        .then(() => {
          if (location.hash !== `#/edit/${id}`) return;
          const f = store.getEdit(id);
          root.querySelector('[data-slot="photos"]').innerHTML = photoShots(f);
          root.querySelector('[data-slot="submit"]').innerHTML = submitBar(f, true);
        })
        .catch((error) => FC.app.toast(FC.errorMessage(error)))
        .finally(() => loading.delete(id));
    },
  };
})();
