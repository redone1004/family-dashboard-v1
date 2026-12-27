window.FC = window.FC || {};

/* 화면 상태 + 날짜 계산 + 지적 상태 변경 (저장은 FC.db) */
FC.store = (() => {
  const WEEK = ['일', '월', '화', '수', '목', '금', '토'];
  /* '반려' = 요청자가 완료 확인을 돌려보냄(화면: 다시 부탁), '거절' = 받는 사람이 거절함 */
  const STATUSES = ['접수', '대응중', '완료보고', '종결', '반려', '거절'];
  const PRIORITIES = ['긴급', '보통', '낮음'];
  const PENDING = ['접수', '대응중', '반려'];
  const REPORT_TYPES = ['완료', '연기', '거절'];
  /* 예전에 저장한 값 */
  const OLD_TYPES = { '했어요': '완료', '일정 바꿔줘요': '연기', '안 해도 돼요': '거절' };
  const reportType = (v) => OLD_TYPES[v] || str(v);

  const state = {
    items: null,  // null = 불러오는 중
    error: null,
    busy: false,  // 저장 중(중복 제출 방지)
    list: { filter: 'all', trade: '전체', sort: 'due', searching: false, query: '', scrollTop: 0, chipsLeft: 0 },
    drafts: {},   // 완료보고 작성 중인 값
    comments: {}, // 입력 중인 코멘트
    photos: {},   // 불러온 사진 { id: { 'site-0': src, before: src } }
    form: null,   // 지적 등록 입력값
    edits: {},    // 반려된 부탁 수정 중인 값
  };

  const pad = (n) => String(n).padStart(2, '0');
  const isoDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parse = (iso) => new Date(iso + 'T00:00:00');
  const today = () => isoDate(new Date());
  const addDays = (n) => { const d = parse(today()); d.setDate(d.getDate() + n); return isoDate(d); };
  const mmdd = (iso) => iso.slice(5).replace('-', '.');
  const weekday = (iso) => WEEK[parse(iso).getDay()];
  const dday = (item) => Math.round((parse(item.due) - parse(today())) / 86400000);
  const clock = () => { const d = new Date(); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
  const now = () => `${mmdd(today())} ${clock()}`;
  const event = (type, text) => ({ type, time: now(), text, at: Date.now(), by: FC.role.get() || '' });

  /* DB의 값은 누가 어떻게 넣었을지 모르므로 화면에 쓰기 전에 형식을 맞춤 */
  const str = (v) => (typeof v === 'string' ? v : '');
  const arr = (v) => (Array.isArray(v) ? v.filter((x) => x !== null && x !== undefined) : []);
  const oneOf = (v, list, fallback) => (list.includes(v) ? v : fallback);
  const date = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(parse(v).getTime()) ? v : today());
  const image = (v) => (/^data:image\/(jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(v) ? v : '');

  const normalize = (doc) => ({
    id: doc.id,
    title: str(doc.title) || '(제목 없음)',
    site: str(doc.site),
    trade: oneOf(doc.trade, FC.TRADES, FC.TRADES[0]),
    loc: str(doc.loc),
    status: oneOf(doc.status, STATUSES, '접수'),
    priority: oneOf(doc.priority, PRIORITIES, '보통'),
    due: date(doc.due),
    who: str(doc.who),
    desc: str(doc.desc),
    declineReason: str(doc.declineReason),
    revisedAt: Number(doc.revisedAt) || 0,
    assignee: str(doc.assignee),
    regDate: date(doc.regDate),
    regTime: str(doc.regTime),
    doneDate: str(doc.doneDate),
    thumb: image(doc.thumb),
    photoCount: Number(doc.photoCount) || 0,
    history: arr(doc.history).map((h) => ({ type: str(h.type), time: str(h.time), text: str(h.text), at: Number(h.at) || 0, by: str(h.by) })),
    draft: doc.draft || null,
    report: doc.report ? normalizeReport(doc.report) : null,
  });

  const normalizeReport = (r) => ({
    type: reportType(r.type), text: str(r.text), date: str(r.date), at: str(r.at),
    notify: !!r.notify,
    targets: arr(r.targets).map(str),
  });

  const setItems = (docs) => {
    const items = docs.filter((d) => /^[\w-]+$/.test(d.id)).map(normalize);
    /* 다른 기기에서 수정해 다시 부탁했으면 받아 둔 사진을 버리고 새로 불러옴 */
    items.forEach((x) => {
      const old = find(x.id);
      if (old && old.revisedAt !== x.revisedAt) delete state.photos[x.id];
    });
    state.items = items;
    state.error = null;
  };

  const find = (id) => state.items?.find((x) => x.id === id);
  const isPending = (x) => PENDING.includes(x.status);
  const isSoon = (x) => isPending(x) && dday(x) <= 3;
  const canReport = (x) => isPending(x);

  /* ---------- 내 할 일 · 알림 (역할 기준) ---------- */
  const byDue = (a, b) => dday(a) - dday(b);
  const mine = () => (state.items || []).filter((x) => x.trade === FC.role.get() && isPending(x)).sort(byDue);
  const requested = () => (state.items || []).filter((x) => x.who === FC.role.get() && x.status !== '종결').sort(byDue);

  /* 내가 받는 사람이거나 요청자인 글의 움직임 중, 내가 한 게 아닌 것 */
  const alerts = () => {
    const name = FC.role.get();
    const out = [];
    (state.items || []).forEach((x) => {
      const involved = x.trade === name || x.who === name || (x.report?.notify && x.report.targets.includes(name));
      if (involved) x.history.forEach((h) => { if (h.by !== name) out.push({ item: x, h }); });
    });
    return out.sort((a, b) => b.h.at - a.h.at).slice(0, 40);
  };
  const unreadCount = () => { const seen = FC.role.seen(); return alerts().filter((a) => a.h.at > seen).length; };

  /* ---------- 거절 → 수정 → 재요청 ---------- */
  const canDecline = (x) => isPending(x) && x.trade === FC.role.get();
  const canResubmit = (x) => x.status === '거절' && (x.who === FC.role.get() || FC.role.isKing());

  /* 사진은 다 불러오기 전까지 null (그 상태로 보내면 기존 사진이 지워지므로 제출을 막음) */
  function getEdit(id) {
    if (state.edits[id]) return state.edits[id];
    const x = find(id);
    state.edits[id] = {
      title: x.title, trade: x.trade, priority: x.priority, due: x.due, who: x.who, desc: x.desc,
      photos: x.photoCount ? null : [],
    };
    return state.edits[id];
  }

  async function loadEditPhotos(id) {
    await loadPhotos(id);
    const photos = state.photos[id];
    getEdit(id).photos = Object.keys(photos).filter((k) => k.startsWith('site-')).sort().map((k) => photos[k]).filter(Boolean);
  }

  async function resubmit(id, maxPhotos) {
    const f = getEdit(id);
    if (!formRequirements(f).ready || !f.photos) return false;
    const name = FC.CONFIG.userName;
    const fields = {
      title: f.title.trim(), trade: f.trade, priority: f.priority, due: f.due, who: f.who.trim(), desc: f.desc.trim(),
      photoCount: f.photos.length,
      thumb: f.photos.length ? await FC.image.shrink(f.photos[0], 160) : '',
    };
    /* 남는 사진 칸과 지난 완료보고 사진은 삭제 */
    const writes = { action: null, before: null, after: null };
    for (let i = 0; i < Math.max(maxPhotos, find(id)?.photoCount || 0); i += 1) writes[`site-${i}`] = f.photos[i] || null;
    const patch = await FC.db.transition(id, (data) => (data.status === '거절'
      ? {
        ...fields, status: '접수', declineReason: '', report: null, draft: null, doneDate: '', revisedAt: Date.now(),
        history: [...arr(data.history), event('resubmitted', `${name}님이 수정해서 다시 부탁했어요.`)],
      }
      : null), writes);
    if (!patch) return false;
    apply(id, patch);
    state.photos[id] = Object.fromEntries(f.photos.map((src, i) => [`site-${i}`, src]));
    delete state.edits[id];
    delete state.drafts[id];
    return true;
  }

  /* 관리자 모드(왕)에서만 삭제 */
  async function deleteIssue(id) {
    if (!FC.role.isAdmin()) throw new Error('관리자 모드가 꺼져 있어요.');
    await FC.db.deleteIssue(id);
    if (state.items) state.items = state.items.filter((x) => x.id !== id);
    delete state.photos[id];
    delete state.drafts[id];
    delete state.edits[id];
  }

  function matches(x, filter) {
    if (filter === 'all') return true;
    if (filter === 'pending') return isPending(x);
    if (filter === 'soon') return isSoon(x);
    if (filter === 'done') return x.status === '종결' && x.doneDate === today();
    return x.status === filter;
  }

  function visibleItems() {
    const { filter, trade, sort, query } = state.list;
    const word = query.trim().toLowerCase();
    const found = (x) => !word || [x.title, x.desc, x.who, x.trade].some((v) => v.toLowerCase().includes(word));
    const rank = { '긴급': 0, '보통': 1, '낮음': 2 };
    const closed = (x) => (x.status === '종결' ? 1 : 0);
    return (state.items || [])
      .filter((x) => (trade === '전체' || x.trade === trade) && matches(x, filter) && found(x))
      .sort((a, b) =>
        closed(a) - closed(b) ||
        (sort === 'urgent' ? rank[a.priority] - rank[b.priority] : 0) ||
        dday(a) - dday(b) ||
        b.id.localeCompare(a.id));
  }

  /* ---------- 지적 등록 ---------- */
  function getForm() {
    state.form ||= { title: '', trade: FC.TRADES[0], priority: '보통', due: today(), who: FC.role.get() || '', desc: '', photos: [] };
    return state.form;
  }

  function formRequirements(f) {
    const list = [['제목', f.title], ['요청자', f.who], ['처리 기한', f.due], ['부탁 내용', f.desc]];
    const missing = list.filter(([, v]) => !v.trim()).map(([k]) => k);
    return { done: list.length - missing.length, total: list.length, ready: !missing.length, missing };
  }

  async function createIssue() {
    const f = getForm();
    const data = {
      title: f.title.trim(), site: '', trade: f.trade, loc: '', priority: f.priority,
      due: f.due, who: f.who.trim(), desc: f.desc.trim(), status: '접수', assignee: FC.CONFIG.userName,
      regDate: today(), regTime: clock(),
      drawings: [],
      history: [event('received', `${f.who.trim()}의 부탁이 등록되었어요.`)],
      photoCount: f.photos.length,
      thumb: f.photos.length ? await FC.image.shrink(f.photos[0], 160) : '',
    };
    const id = await FC.db.createIssue(new Date().getFullYear(), data, f.photos);
    if (!find(id)) state.items = [...(state.items || []), normalize({ ...data, id })];
    state.photos[id] = Object.fromEntries(f.photos.map((src, i) => [`site-${i}`, src]));
    state.form = null;
    return id;
  }

  /* ---------- 상태 변경 ---------- */
  const apply = (id, patch) => {
    const item = find(id);
    if (item) Object.assign(item, patch);
  };

  async function startWork(id) {
    const patch = await FC.db.transition(id, (data) => (data.status === '접수'
      ? { status: '대응중', history: [...arr(data.history), event('started', `${FC.CONFIG.userName}님이 부탁을 시작했어요.`)] }
      : null));
    if (patch) apply(id, patch);
    return !!patch;
  }

  /* 요청자(또는 왕)가 '다 했어요'를 확인: 완료보고 → 종결 / 반려 */
  const canConfirm = (x) => x.status === '완료보고' && (x.who === FC.role.get() || FC.role.isKing());

  async function review(id, accept, reason = '') {
    const name = FC.CONFIG.userName;
    const patch = await FC.db.transition(id, (data) => {
      if (data.status !== '완료보고') return null;
      /* 연기 승인은 끝내는 게 아니라 기한을 옮기고 계속 진행 */
      if (accept && reportType(data.report?.type) === '연기') {
        const due = date(data.report.date);
        return { status: '대응중', due, report: null, history: [...arr(data.history), event('approved', `${name}님이 연기를 승인했어요. 새 기한 ${mmdd(due)}`)] };
      }
      return accept
        ? { status: '종결', doneDate: today(), history: [...arr(data.history), event('closed', `${name}님이 확인했어요. 고마워요!`)] }
        : { status: '반려', history: [...arr(data.history), event('rejected', `${name}님이 다시 부탁했어요.${reason ? ` (${reason})` : ''}`)] };
    });
    if (patch) apply(id, patch);
    return !!patch;
  }

  const addComment =(id, text) => FC.db.addHistory(id, event('comment', `${FC.CONFIG.userName}: ${text}`));

  async function loadPhotos(id) {
    const photos = await FC.db.getPhotos(id);
    state.photos[id] = Object.fromEntries(Object.entries(photos).map(([k, v]) => [k, image(v)]));
  }

  /* ---------- 완료보고 ---------- */
  function getDraft(id) {
    if (state.drafts[id]) return state.drafts[id];
    const item = find(id);
    const saved = item.draft || {};
    const draft = {
      type: REPORT_TYPES.includes(reportType(saved.type)) ? reportType(saved.type) : '완료',
      text: str(saved.text),
      photos: { action: null },
      notify: saved.notify ?? true,
      targets: saved.targets ? arr(saved.targets).map(str) : [FC.TRADES[0]],
      date: str(saved.date) || today(),
      summaryOpen: false,
      phraseOpen: false,
      saved: false,
      touched: {},
    };
    state.drafts[id] = draft;
    return draft;
  }

  const draftValues = ({ type, text, notify, targets, date }) => ({ type, text, notify, targets, date });

  async function saveDraft(id) {
    const values = draftValues(getDraft(id));
    await FC.db.saveDraft(id, values);
    apply(id, { draft: values });
  }

  function requirements(d) {
    /* 거절은 사유가, 연기는 내일 이후 날짜가 필요 */
    const last = d.type === '거절' ? ['거절 사유', !!d.text.trim()]
      : d.type === '연기' ? ['새 날짜', d.date > today()]
        : ['날짜', !!d.date];
    const list = [['처리 방법', !!d.type], last];
    const done = list.filter((r) => r[1]).length;
    return { done, total: list.length, ready: done === list.length, missing: list.filter((r) => !r[1]).map((r) => r[0]) };
  }

  async function submit(id) {
    const draft = getDraft(id);
    if (!requirements(draft).ready) return false;
    const name = FC.CONFIG.userName;
    let patch;
    if (draft.type === '거절') {
      const reason = draft.text.trim().slice(0, 500);
      patch = await FC.db.transition(id, (data) => (isPending(data) && data.trade === FC.role.get()
        ? { status: '거절', declineReason: reason, report: null, draft: null, history: [...arr(data.history), event('declined', `${name}님이 거절했어요. (${reason})`)] }
        : null));
    } else {
      const report = { ...draftValues(draft), at: now() };
      const [type, text] = draft.type === '연기'
        ? ['postponed', `${name}님이 ${mmdd(draft.date)}로 연기를 요청했어요.`]
        : ['reported', `${name}님이 완료했다고 알렸어요.`];
      patch = await FC.db.transition(id, (data) => (canReport(data)
        ? { status: '완료보고', report, history: [...arr(data.history), event(type, text)] }
        : null), draft.photos);
    }
    if (!patch) return false;
    apply(id, { ...patch, draft: null });
    delete state.photos[id];
    delete state.drafts[id];
    return true;
  }

  return {
    state, setItems, find, today, addDays, mmdd, weekday, dday, isPending, isSoon, canReport, matches, visibleItems,
    mine, requested, alerts, unreadCount, deleteIssue, canConfirm, review,
    canDecline, canResubmit, getEdit, loadEditPhotos, resubmit,
    getForm, formRequirements, createIssue, startWork, addComment, loadPhotos,
    getDraft, saveDraft, requirements, submit,
  };
})();

/* 사진은 Firestore 문서에 넣을 수 있게 줄여서 JPEG data URL로 변환 */
FC.image = {
  async shrink(source, max = 1000) {
    const url = typeof source === 'string' ? source : URL.createObjectURL(source);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      const scale = Math.min(1, max / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
      return canvas.toDataURL('image/jpeg', 0.7);
    } finally {
      if (typeof source !== 'string') URL.revokeObjectURL(url);
    }
  },
};

FC.errorMessage = (error) => ({
  'permission-denied': 'Firestore 규칙에서 접근이 거부되었어요. 콘솔의 규칙을 확인해 주세요.',
  unavailable: '네트워크에 연결할 수 없어요. 연결을 확인하고 다시 시도해 주세요.',
  'not-found': 'Firestore 데이터베이스나 문서를 찾을 수 없어요.',
  'invalid-argument': '저장할 수 있는 크기를 넘었거나 잘못된 값이 있어요.',
  sdk: 'Firebase를 불러오지 못했어요. 인터넷 연결을 확인하고 새로고침해 주세요.',
}[error?.code] || '저장하거나 불러오지 못했어요. 잠시 후 다시 시도해 주세요.');
