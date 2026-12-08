export const naviQuestions = {
  discover: {label: '次に何を試してみよう？', unavailable: '提案の根拠になるデータがまだありません。'},
  history: {label: '最近学んだことから、次は何を試せる？', unavailable: '参照できる学習履歴がありません。'},
  interest: {label: '興味のあることから、何を始められる？', unavailable: '登録した関心がありません。'},
  popularity: {label: 'みらいふで人気のテーマは？', unavailable: '参照できる人気の集計がありません。'},
} as const;

export type NaviQuestion = keyof typeof naviQuestions;
export const naviQuestionIds = Object.keys(naviQuestions) as NaviQuestion[];

export function isNaviQuestion(value: unknown): value is NaviQuestion {
  return typeof value === 'string' && Object.hasOwn(naviQuestions, value);
}

export function hasNaviEvidence(question: NaviQuestion, data: {
  history: readonly unknown[];
  interests?: readonly unknown[];
  popularity: {items: readonly {popular: boolean}[]};
}) {
  const history = data.history.length > 0;
  const interest = (data.interests?.length ?? 0) > 0;
  const popularity = data.popularity.items.some(item => item.popular);
  return {discover: history || interest || popularity, history, interest, popularity}[question];
}
