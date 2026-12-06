export const DEMO_SITE_NAME = 'こもれび再生緑地';
export const DEMO_FORMAT = 'green-field-aurathon-demo-v1';
export const LOCAL_EXPORT_FORMAT = 'green-field-aurathon-local-v1';
export const DEMO_NOTICE = '公開審査用の完全架空サンプルです。場所・位置・樹種・人物・活動・日付・数値は表示例であり、実地の記録や実際の予定ではありません。';
export const LOCAL_COORDINATE_SYSTEM = Object.freeze({
  type: 'local-cartesian', unit: 'm', width: 104, height: 76,
  origin: 'top-left', xDirection: 'right', yDirection: 'down', georeferenced: false
});
export const DEMO_FEATURES = Object.freeze({
  plans: true, monitoring: true, meetings: true, actions: true,
  reports: true, zones: true, guide: true
});

// Fresh objects on every call: editing a seeded record must not alter the reset template.
export function createDemoData() {
  const treePoints = [
    [.22,.24], [.36,.20], [.54,.18], [.72,.25], [.80,.43],
    [.65,.54], [.44,.43], [.27,.52], [.29,.73], [.59,.76]
  ];
  const species = ['コナラ','クヌギ','ヤマザクラ','ケヤキ','エノキ',
    'コナラ','イロハモミジ','シラカシ','コナラ','ヤマザクラ'];
  const record = (id, type, name, points, extra = {}) => ({
    id, type, name, points: points.map(([x,y]) => ({x,y})), photos: [],
    date: '2026-09-01', identification: '', positionStatus: '架空図上のサンプル位置',
    direction: '', observationMethod: '',
    note: '【サンプル】架空の緑地に配置した説明用の記録です。位置・状態は実測値ではありません。',
    fictional: true, revision: 1,
    createdAt: '2026-09-01T00:00:00.000Z', updatedAt: '2026-09-01T00:00:00.000Z',
    ...extra
  });
  const records = treePoints.map((point, index) => record(
    'T' + String(index + 1).padStart(3, '0'), 'tree', species[index] + '（候補・サンプル）', [point],
    {identification: '候補', note: '【サンプル】樹木登録を試すための架空の木です。位置・樹種候補・状態は実地調査に基づきません。'}
  ));
  records.push(
    record('O001', 'organism', 'スミレ類（候補・サンプル）', [[.20,.65]],
      {identification: '候補', observationMethod: '目視'}),
    record('O002', 'organism', 'シジュウカラ（候補・サンプル）', [[.76,.65]],
      {identification: '候補', observationMethod: '目視'}),
    record('F001', 'bench', '入口側ベンチ（サンプル）', [[.48,.86]],
      {direction: '図の上向き（サンプル）'}),
    record('F002', 'fence', '林縁の柵（サンプル）', [[.88,.30],[.88,.70]]),
    record('Z001', 'zone', '林床回復の観測区（サンプル）', [[.12,.12],[.42,.12],[.42,.36],[.12,.36]],
      {note: '【サンプル】踏み込みを減らした場合の林床回復を検討する架空の区画です。実際の管理範囲や合意を示しません。'})
  );

  const activity = (id, kind, title, date, extra) => ({
    id, kind, title, date, fictional: true, revision: 1,
    createdAt: date + 'T00:00:00.000Z', updatedAt: date + 'T00:00:00.000Z',
    note: '【サンプル】架空の活動と表示用の日付です。実際の活動・予定ではありません。',
    ...extra
  });
  const planA = 'sample-plan-a';
  const planB = 'sample-plan-b';
  const sharedObservation = {
    indicator: '林床の植生被覆率', unit: '%',
    method: '1 m四方の模擬観測区を上から見た割合（サンプル）',
    observer: '観測者役A（架空）', conditions: '同じ条件を想定した表示例',
    planId: planA, recordId: 'Z001',
    note: '【サンプル】比較の操作を示すための架空の数値です。実測値や整備の効果を示すものではありません。'
  };
  const entries = [
    activity(planA, 'plans', 'A案｜既存の道を生かして林床を守る（サンプル）', '2026-09-01', {
      status: '構想', recordId: 'Z001', owner: 'デモ担当（架空）',
      baseline: '【サンプル】道の脇に踏まれて草が少なくなった区画があると仮定。',
      goal: '既存の道を使い、林床が自然に回復する余地を確保する。',
      method: '既存の道に沿う園路候補を描き、回復区画への踏み込みを減らす案と現状維持を比較する。',
      indicator: '林床の植生被覆率'
    }),
    activity(planB, 'plans', 'B案｜迂回して回復区画を広く取る（サンプル）', '2026-09-01', {
      status: '構想', recordId: 'Z001', owner: 'デモ担当（架空）',
      baseline: '【サンプル】A案と同じ架空の現況を使った比較案。',
      goal: '樹木と林床から距離を取り、より広い回復区画を確保できるか検討する。',
      method: '迂回する園路候補を描き、距離、樹木との近さ、手を加える範囲をA案と比較する。実施設計ではない。',
      indicator: '林床の植生被覆率'
    }),
    activity('sample-meeting-01', 'meetings', '園路2案と自然回復の範囲を話し合う（サンプル）', '2026-09-08', {
      status: '継続協議', participants: '住民役A・住民役B・管理者役（すべて架空）',
      feedback: '【サンプル】通りやすさに加え、樹木の根と林床を守る観点で比較したい。',
      decision: 'サンプル上の議論として2案を残す。現実の合意・実施決定はない。',
      nextStep: 'A案とB案の図を並べ、現状維持も含めて比較する（例示）。',
      planId: planA, recordId: 'Z001', owner: '記録担当役（架空）'
    }),
    activity('sample-action-01', 'actions', '観測区の目印を置く作業（サンプル）', '2026-09-10', {
      status: '完了', owner: '作業者役A（架空）',
      method: '【サンプル】模擬観測区の四隅に目印を置く想定。伐採や掘削は扱わない。',
      result: '同じ場所を比べるための観測区を示した、という架空の作業記録。',
      approval: 'サンプル上の想定条件。現実の許可・合意・作業実績を示すものではない。',
      nextStep: '同じ範囲と指標で観察を続ける操作を試す。',
      planId: planA, recordId: 'Z001'
    }),
    activity('sample-monitoring-before', 'monitoring', '林床回復区の定点（サンプル）', '2026-09-01', {
      ...sharedObservation, value: '25', phase: '整備前'
    }),
    activity('sample-monitoring-after', 'monitoring', '林床回復区の定点（サンプル）', '2026-10-01', {
      ...sharedObservation, value: '42', phase: '整備後'
    })
  ];
  return {
    records, entries, counters: {T: 10, O: 2, F: 2, Z: 1}, features: {...DEMO_FEATURES}
  };
}
