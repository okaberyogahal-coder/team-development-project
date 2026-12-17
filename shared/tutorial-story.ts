export const TUTORIAL_STORAGE_KEY = 'melife_tutorial_state_v1';

export type TutorialStepId =
  | 'profile'
  | 'learn'
  | 'teach'
  | 'navi'
  | 'birdwatch'
  | 'plaza-action'
  | 'plaza-connect';

export type TutorialPhase = 'idle' | 'intro' | 'running' | 'completed';

export type TutorialChapter = {
  id: TutorialStepId;
  chapterLabel: string;
  title: string;
  route: string;
  routeLabel: string;
  story: string;
  actionHint: string;
  completedHint: string;
  nextCta: string;
  targetKey: string;
};

export const TUTORIAL_PERSONA = {
  name: 'はるさん',
  subtitle: '定年退職後、新しい楽しみを探し始めた方',
  interests: ['自然', '旅行', 'DIY'],
  wantsToLearn: ['身近な生き物の種類や特徴', '季節ごとの自然の変化'],
  teaches: ['DIY', '家具の修理', '工具の使い方'],
  introLines: [
    '定年退職後、仕事に出かけることがなくなり、以前より外出する機会が少なくなったはるさん。毎日同じような生活に少し物足りなさを感じ、何か新しい楽しみを見つけたいと思うようになりました。',
    'ミライフで「自然や生き物を学ぶ」こと、そして得意な「DIYを教える」ことから、新しい毎日が始まります。',
  ],
  finaleLines: [
    'AI未来ナビの「野鳥観察を始めてみませんか？」という提案をきっかけに、近くの公園へ出かけたはるさん。',
    '学び合いと広場での交流を通して、外出する楽しみと新しい仲間を見つけることができました。',
  ],
} as const;

export const TUTORIAL_CHAPTERS: readonly TutorialChapter[] = [
  {
    id: 'profile',
    chapterLabel: 'STEP 1',
    title: 'はるさんのプロフィールを見る',
    route: '/account',
    routeLabel: 'マイページへ',
    story: 'まずはマイページで、はるさんの興味（自然・旅行・DIY）、学びたいこと、教えられることと3Dアバターを確認しましょう。',
    actionHint: '登録されている「興味・学びたいこと・教えられること」を確認したら、次のステップへ進みます。',
    completedHint: 'プロフィールを確認しました！次は興味のある「自然や生き物」を学びに行きましょう。',
    nextCta: '次へ：自然の教材を探す',
    targetKey: 'account-profile',
  },
  {
    id: 'learn',
    chapterLabel: 'STEP 2',
    title: '自然や生き物の教材をひらく',
    route: '/materials',
    routeLabel: '教材を探すへ',
    story: '以前から少し興味のあった「自然や身近な生き物」について、みんなの教材から自分のペースで学び始めます。',
    actionHint: '公開教材の一覧から、自然・生き物・季節の教材を1つクリックして開いてみましょう。',
    completedHint: '教材を開けました！内容を確認したら、次は得意な DIY を教える画面を見てみましょう。',
    nextCta: '次へ：教える画面へ',
    targetKey: 'materials-list',
  },
  {
    id: 'teach',
    chapterLabel: 'STEP 3',
    title: '得意なDIYを教える画面を見る',
    route: '/materials/manage',
    routeLabel: '自分の教材へ',
    story: '長年の経験を活かして、得意な「DIY・家具の修理・工具の使い方」の知識をほかの利用者に届ける側にも挑戦します。',
    actionHint: 'はるさんが公開しているDIY教材を開くか、「新しい教材をつくる」を押して作成画面を見てみましょう（保存は不要です）。',
    completedHint: '教える画面を確認できました！学びと発信を続けたはるさんに、AI未来ナビから新しい提案が届きます。',
    nextCta: '次へ：AI未来ナビをひらく',
    targetKey: 'materials-manage',
  },
  {
    id: 'navi',
    chapterLabel: 'STEP 4',
    title: 'AI未来ナビで新しい一歩に出会う',
    route: '/ai-navi',
    routeLabel: 'AI未来ナビへ',
    story: '学習を続けるうちに、AI未来ナビがはるさんの関心と学びから、思いがけない新しい楽しみを提案してくれます。',
    actionHint: '質問を選んで「同意してナビに聞く」を押してみましょう（チュートリアル専用のストーリー提案が届きます）。',
    completedHint: '「野鳥観察を始めてみませんか？」の提案が届きました！次は提案された野鳥観察の教材を開いて学んでみましょう。',
    nextCta: '次へ：野鳥観察を学ぶ',
    targetKey: 'navi-submit',
  },
  {
    id: 'birdwatch',
    chapterLabel: 'STEP 5',
    title: '提案された野鳥観察を学ぶ',
    route: '/ai-navi',
    routeLabel: 'AI未来ナビへ',
    story: 'AI未来ナビの提案をきっかけに、はじめての野鳥観察に挑戦！まずは関連教材で公園での楽しみ方を学びます。',
    actionHint: '#1「野鳥観察を始めてみませんか？」にある「はじめての野鳥観察入門」から「教材を開く →」を押してみましょう。',
    completedHint: '野鳥観察の教材を開けました！PDF資料も確認したら、次は3D広場へ出て新しい仲間と交流しましょう。',
    nextCta: '次へ：3D広場へ出かける',
    targetKey: 'navi-birdwatch',
  },
  {
    id: 'plaza-action',
    chapterLabel: 'STEP 6',
    title: '3D広場でリアクションする',
    route: '/plaza',
    routeLabel: '3D広場へ',
    story: '野鳥観察をきっかけに外出の楽しみが広がったはるさん。3D広場へ出て、みんなと気軽に挨拶してみましょう。',
    actionHint: '左下の「アクション（手を振る・拍手など）」か「ひとこと」を押して、広場で挨拶してみましょう。',
    completedHint: 'ナイスリアクション！最後に、同じ趣味の仲間と話す交流室か、記念写真撮影を体験しましょう。',
    nextCta: '次へ：交流室＆記念写真へ',
    targetKey: 'plaza-quick-tools',
  },
  {
    id: 'plaza-connect',
    chapterLabel: 'STEP 7',
    title: '交流室へ入るか、記念写真を撮る',
    route: '/plaza',
    routeLabel: '3D広場へ',
    story: '同じ趣味を持つ仲間との交流も生まれ、新しい毎日が始まりました。交流室に入ってみるか、広場で記念写真を1枚撮ってみましょう。',
    actionHint: '下の「3 つながる」から交流室に入るか、左下の「撮影」で記念写真を1枚撮るとストーリー完了です！',
    completedHint: 'すべての体験を達成しました！はるさんのストーリーのまとめを見ましょう。',
    nextCta: 'エンディングを見る',
    targetKey: 'plaza-connect',
  },
];

export type TutorialNaviMockItem = {
  theme: string;
  reason: string;
  firstStep: string;
  basis: 'interest' | 'history';
  evidenceLabels: readonly string[];
  materialKeywords: readonly string[];
};

export const TUTORIAL_NAVI_MOCK_SUGGESTIONS: readonly TutorialNaviMockItem[] = [
  {
    theme: '野鳥観察を始めてみませんか？',
    reason: '「自然」への関心と「身近な生き物の種類や特徴」「季節ごとの自然の変化」の学びから、身近な公園で四季の変化を感じられる野鳥観察がぴったりです。',
    firstStep: 'まずは近くの公園を15分だけ歩いて、鳴き声のする木の上を見上げてみましょう。双眼鏡がなくてもスマートフォンのカメラで気軽に始められます。',
    basis: 'interest',
    evidenceLabels: [
      '登録した関心：自然・旅行',
      '学びたいこと：身近な生き物の種類や特徴・季節ごとの自然の変化',
    ],
    materialKeywords: ['野鳥観察', '野鳥'],
  },
  {
    theme: '公園で見つけた生き物や季節の草花を記録してみる',
    reason: '学び始めた自然の知識を実際の散歩と結びつけると、いつもの近所の道でも新しい発見が増え、外出の楽しみが広がります。',
    firstStep: '次の散歩で「今日いちばん気になった生き物や花」を3枚だけ写真に撮って見返してみましょう。',
    basis: 'history',
    evidenceLabels: [
      'これまでの学び：自然・身近な生き物の教材',
      '登録した関心：自然・旅行',
    ],
    materialKeywords: ['身近な生き物', '季節ごとの自然'],
  },
  {
    theme: 'DIYで作る小さなバードフィーダー（野鳥のえさ台）',
    reason: '得意な「DIY・家具の修理・工具の使い方」と、新しく出会った「野鳥観察」を組み合わせると、ものづくりと自然観察の両方を同時に楽しめます。',
    firstStep: '自宅にある端材や身近な木材を使って、シンプルなえさ台のサイズをメモに描いてみましょう。',
    basis: 'interest',
    evidenceLabels: [
      '教えられること：DIY・家具の修理・工具の使い方',
      '登録した関心：自然・DIY',
    ],
    materialKeywords: ['野鳥のえさ台', '木工DIY', '工具の使い方', '家具修理'],
  },
];

export function matchTutorialMockMaterials(
  keywords: readonly string[],
  materials: readonly {id: string; title: string}[],
  limit = 2,
): string[] {
  const matched: string[] = [];
  for (const kw of keywords) {
    for (const item of materials) {
      if (matched.length >= limit) return matched;
      if (!matched.includes(item.id) && item.title.includes(kw)) {
        matched.push(item.id);
      }
    }
  }
  return matched;
}

export type PersistedTutorialState = {
  phase: TutorialPhase;
  stepIndex: number;
  completedSteps: TutorialStepId[];
  minimized: boolean;
};

export const INITIAL_TUTORIAL_STATE: PersistedTutorialState = {
  phase: 'idle',
  stepIndex: 0,
  completedSteps: [],
  minimized: false,
};

const VALID_STEPS = new Set<string>(TUTORIAL_CHAPTERS.map(c => c.id));
const VALID_PHASES = new Set<string>(['idle', 'intro', 'running', 'completed']);

export function normalizeTutorialState(raw: unknown): PersistedTutorialState {
  if (!raw || typeof raw !== 'object') return INITIAL_TUTORIAL_STATE;
  const src = raw as Record<string, unknown>;
  const phase = typeof src.phase === 'string' && VALID_PHASES.has(src.phase)
    ? (src.phase as TutorialPhase)
    : 'idle';
  const rawIndex = typeof src.stepIndex === 'number' && Number.isFinite(src.stepIndex)
    ? Math.floor(src.stepIndex)
    : 0;
  const stepIndex = Math.min(TUTORIAL_CHAPTERS.length - 1, Math.max(0, rawIndex));
  const completedSteps = Array.isArray(src.completedSteps)
    ? Array.from(new Set(src.completedSteps.filter((id): id is TutorialStepId => typeof id === 'string' && VALID_STEPS.has(id))))
    : [];
  const minimized = src.minimized === true;
  return {phase, stepIndex, completedSteps, minimized};
}

export function isPublicMaterialDetailPath(pathname: string | null): boolean {
  if (!pathname) return false;
  return /^\/materials\/[^/]+$/.test(pathname) && pathname !== '/materials/manage';
}

export function isNaviMaterialSearch(search: string | null | undefined): boolean {
  if (!search) return false;
  const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  const from = params.get('from');
  return from === 'navi' || from === 'plaza';
}

export function isOnTutorialChapterRoute(chapter: TutorialChapter, pathname: string | null): boolean {
  if (!pathname) return false;
  switch (chapter.id) {
    case 'profile':
      return pathname === '/account' || pathname.startsWith('/account/');
    case 'learn':
      return pathname === '/materials' || isPublicMaterialDetailPath(pathname);
    case 'teach':
      return pathname === '/materials/manage' || pathname.startsWith('/materials/manage/');
    case 'navi':
      return pathname === '/ai-navi' || pathname.startsWith('/plaza');
    case 'birdwatch':
      return pathname === '/ai-navi' || isPublicMaterialDetailPath(pathname);
    case 'plaza-action':
    case 'plaza-connect':
      return pathname === '/plaza' || pathname.startsWith('/plaza/');
  }
}

export function routeAutoCompletesStep(
  stepId: TutorialStepId,
  pathname: string | null,
  search?: string | null,
): boolean {
  if (!pathname) return false;
  switch (stepId) {
    case 'profile':
      return pathname === '/account';
    case 'learn':
      // Opened any specific public material detail page (/materials/<id>)
      return isPublicMaterialDetailPath(pathname);
    case 'teach':
      // Opened new material form or an existing material editor (/materials/manage/<id|new>)
      return /^\/materials\/manage\/[^/]+$/.test(pathname);
    case 'birdwatch':
      // Opened a recommended material from AI Navi (/materials/<id>?from=navi|plaza)
      return isPublicMaterialDetailPath(pathname) && isNaviMaterialSearch(search);
    default:
      return false;
  }
}
