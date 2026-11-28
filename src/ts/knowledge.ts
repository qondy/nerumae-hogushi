// 入浴剤選びの豆知識（湯活から移植。一般的な情報で医療的な助言ではない）
export interface KnowledgeEntry {
  id: string;
  category: string;
  emoji: string;
  title: string;
  summary: string;
  points: string[];
}

export const KNOWLEDGE_CATEGORIES = [
  '効果で選ぶ',
  '成分で選ぶ',
  'タイプで選ぶ',
  '使い方の注意',
] as const;

export const KNOWLEDGE_ENTRIES: KnowledgeEntry[] = [
  {
    id: 'carbonate',
    category: '効果で選ぶ',
    emoji: '<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="24" cy="36" r="10"/><circle cx="42" cy="24" r="6"/><circle cx="40" cy="44" r="4"/></svg>',
    title: '炭酸ガス系',
    summary: '炭酸ガスが血管を広げ、血行促進や疲労回復をサポートするタイプ。',
    points: [
      '発泡タイプは長湯よりも短時間(5〜10分)でも温浴効果を感じやすい',
      '冷え性や肩こりが気になる日に向いている',
      '追い焚き配管に使えないタイプがあるので表示を確認',
    ],
  },
  {
    id: 'herbal',
    category: '効果で選ぶ',
    emoji: '<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="M32 52 V30"/><path d="M32 34 C20 30 18 18 30 16"/><path d="M32 34 C44 30 46 18 34 16"/></svg>',
    title: '生薬・和漢系',
    summary: '生薬エキスでじんわりと体を温め、湯冷めしにくいのが特徴。',
    points: [
      '冬場や冷えが強い日、しっかり温まりたいときに向いている',
      '香りが独特なものが多いので好みが分かれやすい',
      '肌への刺激がまれにあるため、敏感肌は少量から試す',
    ],
  },
  {
    id: 'epsom',
    category: '効果で選ぶ',
    emoji: '<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 14 H42 L38 50 H26 Z"/><line x1="24" y1="24" x2="40" y2="24"/><circle cx="32" cy="18" r="1.5" fill="currentColor" stroke="none"/></svg>',
    title: 'エプソムソルト系',
    summary: '硫酸マグネシウムが主成分。発汗を促し、運動後のケアに人気。',
    points: [
      '無香料・無着色のものが多く、シンプルに使いたい人向け',
      '汗をしっかりかきたい日や運動後のリカバリーに',
      '入れすぎず、目安量(スプーン1〜2杯程度)を守る',
    ],
  },
  {
    id: 'aroma',
    category: '効果で選ぶ',
    emoji: '<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="32" cy="18" r="7"/><circle cx="46" cy="32" r="7"/><circle cx="32" cy="46" r="7"/><circle cx="18" cy="32" r="7"/><circle cx="32" cy="32" r="6" fill="currentColor" stroke="none"/></svg>',
    title: 'アロマ・精油系',
    summary: '香りによるリラックス効果を重視したタイプ。',
    points: [
      '就寝前はラベンダーやカモミールなど鎮静系の香りが向いている',
      '朝や気分転換にはシトラス系など爽やかな香りが向いている',
      '天然精油配合か合成香料かで香りの持続時間が変わる',
    ],
  },
  {
    id: 'moisture',
    category: '効果で選ぶ',
    emoji: '<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="M32 10 C42 26 48 34 48 42 A16 16 0 0 1 16 42 C16 34 22 26 32 10 Z"/></svg>',
    title: '保湿系',
    summary: 'セラミドやヒアルロン酸などを配合し、入浴中の乾燥を防ぐタイプ。',
    points: [
      '乾燥肌・敏感肌の人、冬場の肌がつっぱりやすい人に向いている',
      '白濁タイプは保湿油分を含むことが多く、浴槽の掃除がやや手間になることも',
      '入浴後の保湿ケアと合わせるとより効果的',
    ],
  },
  {
    id: 'ingredient-label',
    category: '成分で選ぶ',
    emoji: '<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="28" cy="28" r="16"/><line x1="40" y1="40" x2="52" y2="52"/></svg>',
    title: '成分表示の見方',
    summary: '「無機塩類系」か「炭酸ガス系」か「生薬系」かでおおまかな効果が変わる。',
    points: [
      'パッケージの効能表示（温浴効果・肩こり・冷え性など）を確認する',
      '合成香料・着色料が気になる場合は無添加表示を確認',
      '敏感肌は「敏感肌用」「低刺激」表記のものから試す',
    ],
  },
  {
    id: 'skin-sensitivity',
    category: '成分で選ぶ',
    emoji: '<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><rect x="12" y="26" width="40" height="12" rx="6" transform="rotate(-25 32 32)"/><circle cx="24" cy="36" r="1.5" fill="currentColor" stroke="none"/><circle cx="40" cy="28" r="1.5" fill="currentColor" stroke="none"/></svg>',
    title: '肌への刺激を避けるコツ',
    summary: '肌荒れ中や体調不良時は刺激の少ないタイプを選ぶのが安心。',
    points: [
      '炭酸ガス系・生薬系は刺激を感じることがあるため肌荒れ時は避ける',
      '無香料・無着色・低刺激処方をまず試す',
      '違和感があればすぐに洗い流し、使用を中止する',
    ],
  },
  {
    id: 'type-powder',
    category: 'タイプで選ぶ',
    emoji: '<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><ellipse cx="32" cy="22" rx="10" ry="14"/><line x1="32" y1="36" x2="32" y2="54"/></svg>',
    title: '粉末・顆粒タイプ',
    summary: '溶けやすく価格も手頃。毎日使いの定番。',
    points: [
      'コストを抑えて毎日続けたい人向け',
      '湿気を吸うと固まりやすいので保管は密閉容器がおすすめ',
      '溶け残りが浴槽に付着することがあるので入浴後は軽く流す',
    ],
  },
  {
    id: 'type-liquid',
    category: 'タイプで選ぶ',
    emoji: '<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><rect x="24" y="20" width="16" height="34" rx="4"/><rect x="27" y="10" width="10" height="10" rx="2"/></svg>',
    title: '液体タイプ',
    summary: '少量で香り・保湿効果が出やすく、計量しやすい。',
    points: [
      '香りや保湿感を重視したい人向け',
      'キャップやポンプで使用量を調整しやすい',
      '粉末より単価がやや高め',
    ],
  },
  {
    id: 'type-tablet',
    category: 'タイプで選ぶ',
    emoji: '<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><g transform="rotate(45 32 32)"><rect x="14" y="23" width="36" height="18" rx="9"/><line x1="32" y1="23" x2="32" y2="41"/></g></svg>',
    title: '錠剤・タブレットタイプ',
    summary: '1回分が個包装で持ち運びやすく、旅行にも便利。',
    points: [
      '出張や旅行先の浴槽でも使いやすい',
      '発泡感を楽しみたい炭酸ガス系に多い',
      '個包装のぶん割高になりやすい',
    ],
  },
  {
    id: 'usage-amount',
    category: '使い方の注意',
    emoji: '<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="M32 10 V54"/><path d="M14 20 H50"/><path d="M14 20 L8 34 Q14 40 20 34 Z"/><path d="M50 20 L44 34 Q50 40 56 34 Z"/><rect x="22" y="50" width="20" height="6" rx="2"/></svg>',
    title: '使用量の目安を守る',
    summary: '入れすぎは肌刺激や浴槽・追い焚き配管の傷みにつながることがある。',
    points: [
      'パッケージ記載の目安量（浴槽の水量に対する量）を守る',
      '効果を強くしたいからと倍量を入れるのは避ける',
      '色や香りが強いタイプは特に規定量を意識する',
    ],
  },
  {
    id: 'usage-bathtub',
    category: '使い方の注意',
    emoji: '<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 34 H52 V44 Q52 52 44 52 H20 Q12 52 12 44 Z"/><line x1="9" y1="34" x2="55" y2="34"/><path d="M20 40 Q24 36 28 40 Q32 44 36 40 Q40 36 44 40"/><line x1="16" y1="24" x2="16" y2="34"/></svg>',
    title: '浴槽・追い焚き機能への影響',
    summary: '入浴剤の種類によっては追い焚き配管の対応可否が異なる。',
    points: [
      '「24時間風呂対応」「追い焚き配管OK」の表示を確認する',
      '硫黄成分や濁り湯タイプは配管を傷める場合があるため要注意',
      '不明な場合は無色透明・無機塩類系を選ぶと比較的安心',
    ],
  },
  {
    id: 'usage-family',
    category: '使い方の注意',
    emoji: '<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="32" cy="26" r="14"/><path d="M20 50 Q20 38 32 38 Q44 38 44 50"/></svg>',
    title: '家族構成に合わせた選び方',
    summary: '妊娠中・乳幼児・ペットがいる家庭では成分に配慮が必要。',
    points: [
      '妊娠中や乳幼児と入る場合は無添加・低刺激タイプが安心',
      '香りが強いタイプは小さな子どもが嫌がることがある',
      '不安な場合はパッケージの注意書きや医師に確認する',
    ],
  },
  {
    id: 'storage',
    category: '使い方の注意',
    emoji: '<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 20 L32 10 L54 20 L32 30 Z"/><path d="M10 20 V46 L32 56 V30"/><path d="M54 20 V46 L32 56"/></svg>',
    title: '保管のコツ',
    summary: '湿気や直射日光は品質劣化の原因になる。',
    points: [
      '粉末タイプは湿気を避け、フタをしっかり閉めて保管する',
      '直射日光や高温多湿の場所は香り・成分が劣化しやすい',
      '開封後はなるべく早めに使い切る',
    ],
  },
];
