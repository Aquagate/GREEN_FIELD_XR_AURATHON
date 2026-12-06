const record = {key: 'recordId', label: '関連する調査記録・写真', type: 'record', extra: true};
const plan = {key: 'planId', label: '関連する再生計画', type: 'plan', extra: true};
const owner = {key: 'owner', label: '担当', extra: true};
const nextStep = {key: 'nextStep', label: '次にすること', type: 'textarea', extra: true};
const dueDate = {key: 'dueDate', label: '次の対応期限', type: 'date', extra: true};
const dated = label => ({key: 'date', label, type: 'date', required: true});
const titled = (label, placeholder) => ({key: 'title', label, placeholder, required: true});
const status = options => ({key: 'status', label: '進み具合', type: 'select', options});

export const modules = {
  plans: {
    label: '再生計画', add: '計画を追加', singular: '再生計画',
    empty: '気になる場所と、そこで確かめたいことから計画を始められます。',
    fields: [
      titled('計画名', '例　林縁に春の草花が育つ条件を調べる'), dated('計画日'),
      status(['構想', '協議中', '合意済み', '実施中', '評価中', '完了', '保留']),
      {key: 'baseline', label: '現状・課題', type: 'textarea'},
      {key: 'goal', label: '目指す状態', type: 'textarea'},
      {key: 'method', label: '試す手入れ・進め方', type: 'textarea', extra: true},
      {key: 'indicator', label: '変化を確かめる指標', extra: true},
      {key: 'reviewDate', label: '見直し予定日', type: 'date', extra: true}, owner, record
    ]
  },
  meetings: {
    label: '協議・合意', add: '協議を追加', singular: '協議記録',
    empty: '市や住民と話した内容を、意見、合意したこと、次の対応に分けて残せます。',
    fields: [
      titled('議題', '例　園路沿いの草刈り範囲'), dated('協議日'),
      status(['予定', '協議中', '継続協議', '合意済み', '終了']),
      {key: 'participants', label: '参加者・関係先', placeholder: '例　公園緑地課、地元町会'},
      {key: 'feedback', label: '意見・要望・未解決の論点', type: 'textarea'},
      {key: 'decision', label: '合意・決定したこと', type: 'textarea'},
      nextStep, owner, dueDate, plan, record
    ]
  },
  actions: {
    label: '作業記録', add: '作業を追加', singular: '作業記録',
    empty: '整備を予定した日や実施した内容、担当、現地で分かったことを残せます。',
    fields: [
      titled('作業名', '例　園路の草刈り'), dated('作業日・予定日'),
      status(['予定', '調整中', '実施中', '完了', '見送り']),
      {...owner, label: '実施者・担当', extra: false},
      {key: 'method', label: '作業範囲・方法', type: 'textarea'},
      {key: 'result', label: '実施結果・現地での変化', type: 'textarea'},
      {key: 'approval', label: '市との確認・実施条件', type: 'textarea', extra: true},
      nextStep, dueDate, plan, record
    ]
  },
  monitoring: {
    label: '定点観測', add: '観測を追加', singular: '定点観測',
    empty: '地点、指標、単位、測り方をそろえて記録し、前回の値と比較できます。',
    fields: [
      titled('観測地点名', '例　東側の園路脇 A1'), dated('観測日'),
      {key: 'indicator', label: '測る指標', required: true, placeholder: '例　開花した株数'},
      {key: 'value', label: '測定値', type: 'number', required: true},
      {key: 'unit', label: '単位', required: true, placeholder: '例　株'},
      {key: 'method', label: '測り方・調査範囲', required: true, placeholder: '例　1 m 四方で数える'},
      {key: 'phase', label: '整備との関係', type: 'select', options: ['継続観測', '整備前', '整備後']},
      {key: 'observer', label: '観測者', extra: true},
      {key: 'conditions', label: '天候・時刻などの条件', extra: true},
      {key: 'note', label: '気づき・解釈', type: 'textarea', extra: true},
      {key: 'nextDate', label: '次回の観測予定日', type: 'date', extra: true}, plan, record
    ]
  }
};

export function monitoringSeriesKey(entry, recordType) {
  const normalized = ['planId', 'title', 'indicator', 'unit', 'method'].map(key =>
    String(entry[key] || '').trim().normalize('NFKC').replace(/\s+/g, ' ')
  );
  if (recordType === 'tree' || recordType === 'zone') normalized.push(entry.recordId);
  return JSON.stringify(normalized);
}
