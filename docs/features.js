export const features = {
  plans: {label: '再生計画', detail: '現況、目標、試す方法、見直し日', initial: true},
  monitoring: {label: '定点観測', detail: '同じ地点での測定と整備前後の比較', initial: true},
  meetings: {label: '協議・合意', detail: '市や住民の意見、決定事項、次の担当', initial: true},
  actions: {label: '作業記録', detail: '作業の予定、実施者、結果、次の手入れ', initial: true},
  reports: {label: '活動報告', detail: '期間を選び、調査と活動を集計・出力', initial: true},
  zones: {label: '管理区画', detail: '図面に範囲を描いて手入れや観測の計画に結ぶ', initial: true},
  guide: {label: '撮影ガイド', detail: '樹木や生きもの、設備の撮り方', initial: true},
};
export const featureDefaults = Object.fromEntries(
  Object.entries(features).map(([key, value]) => [key, value.initial])
);
