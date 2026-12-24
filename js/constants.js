/**
 * 零用钱大作战 · 萌趣重置版
 * Core constants: coins, special items, difficulties, original chibi characters, key presets
 */

window.PMB = window.PMB || {};

PMB.GRID_COLS = 7;
PMB.GRID_ROWS = 12; // 0..10 为安全区，落入第12格（列高 >= 12）即碰到死亡线结束

// Combo / 提示横幅动效时间：弹出后保持 0.75s，随后用 0.30s 平滑淡出消失
PMB.COMBO_HOLD_SEC = 0.75;
PMB.COMBO_FADE_SEC = 0.30;
PMB.COMBO_TOTAL_SEC = PMB.COMBO_HOLD_SEC + PMB.COMBO_FADE_SEC;

// Classic QQ 零用钱大作战 6 Coin Denominations + 3 Special Orbs
PMB.COINS = {
  1: {
    id: 1, label: '1', next: 5, need: 5, score: 10,
    fillTop: '#f1f5f9', fillMid: '#cbd5e1', fillBot: '#64748b',
    rim: '#475569', text: '#1e293b', shine: '#ffffff', tag: '银分'
  },
  5: {
    id: 5, label: '5', next: 10, need: 2, score: 50,
    fillTop: '#fef08a', fillMid: '#f59e0b', fillBot: '#b45309',
    rim: '#92400e', text: '#78350f', shine: '#fffbeb', tag: '铜五'
  },
  10: {
    id: 10, label: '10', next: 50, need: 5, score: 100,
    fillTop: '#bae6fd', fillMid: '#3b82f6', fillBot: '#1d4ed8',
    rim: '#1e3a8a', text: '#ffffff', shine: '#e0f2fe', tag: '蓝拾'
  },
  50: {
    id: 50, label: '50', next: 100, need: 2, score: 300,
    fillTop: '#a7f3d0', fillMid: '#10b981', fillBot: '#047857',
    rim: '#064e3b', text: '#ffffff', shine: '#ecfdf5', tag: '翠伍拾'
  },
  100: {
    id: 100, label: '100', next: 500, need: 5, score: 800,
    fillTop: '#fecaca', fillMid: '#ef4444', fillBot: '#b91c1c',
    rim: '#7f1d1d', text: '#fff7ed', shine: '#fee2e2', tag: '赤百'
  },
  500: {
    id: 500, label: '500', next: null, need: 2, score: 2500,
    fillTop: '#f5d0fe', fillMid: '#9333ea', fillBot: '#581c87',
    rim: '#ffd54f', text: '#fef08a', shine: '#fae8ff', tag: '紫金王'
  },
  // Special Item Orbs (2+ connected triggers special effect!)
  ER: {
    id: 'ER', isOrb: true, label: 'ER', need: 2, score: 600,
    fillTop: '#ff9a9e', fillMid: '#e11d48', fillBot: '#881337',
    rim: '#ffe4e6', text: '#ffffff', shine: '#fff1f2', name: '消除球'
  },
  RU: {
    id: 'RU', isOrb: true, label: 'RU', need: 2, score: 700,
    fillTop: '#93c5fd', fillMid: '#2563eb', fillBot: '#1e3a8a',
    rim: '#dbeafe', text: '#ffffff', shine: '#eff6ff', name: '升级球'
  },
  FZ: {
    id: 'FZ', isOrb: true, label: 'FZ', need: 2, score: 500,
    fillTop: '#a5f3fc', fillMid: '#06b6d4', fillBot: '#155e75',
    rim: '#ecfeff', text: '#ffffff', shine: '#cffafe', name: '冰冻球'
  }
};

PMB.COIN_ORDER = [1, 5, 10, 50, 100, 500];

// Difficulty Profiles (Controls AI Speed, Intelligence, Drop Rate, Attack Multiplier)
PMB.DIFFICULTIES = {
  easy: {
    id: 'easy',
    name: '萌新',
    stars: '★',
    dropInterval: 7.4,      // seconds per auto-row at Lv1
    minDropInterval: 3.6,
    aiActionDelay: 0.92,    // seconds between AI steps
    aiMoveDelay: 0.16,
    aiLookahead: 1,
    aiSmartness: 0.42,      // probability to pick optimal merge
    aiChainBias: 0.25,
    aiPullChance: 0.04,
    attackMult: 0.75
  },
  normal: {
    id: 'normal',
    name: '普通',
    stars: '★★',
    dropInterval: 6.2,
    minDropInterval: 2.7,
    aiActionDelay: 0.56,
    aiMoveDelay: 0.11,
    aiLookahead: 2,
    aiSmartness: 0.70,
    aiChainBias: 0.55,
    aiPullChance: 0.10,
    attackMult: 1.0
  },
  hard: {
    id: 'hard',
    name: '高手',
    stars: '★★★',
    dropInterval: 5.2,
    minDropInterval: 2.1,
    aiActionDelay: 0.34,
    aiMoveDelay: 0.08,
    aiLookahead: 3,
    aiSmartness: 0.86,
    aiChainBias: 0.80,
    aiPullChance: 0.18,
    attackMult: 1.15
  },
  master: {
    id: 'master',
    name: '大师',
    stars: '★★★★',
    dropInterval: 4.5,
    minDropInterval: 1.7,
    aiActionDelay: 0.20,
    aiMoveDelay: 0.055,
    aiLookahead: 3,
    aiSmartness: 0.95,
    aiChainBias: 0.92,
    aiPullChance: 0.26,
    attackMult: 1.3
  },
  hell: {
    id: 'hell',
    name: '地狱',
    stars: '★★★★★',
    dropInterval: 3.9,
    minDropInterval: 1.35,
    aiActionDelay: 0.125,
    aiMoveDelay: 0.04,
    aiLookahead: 3,
    aiSmartness: 0.99,
    aiChainBias: 1.0,
    aiPullChance: 0.34,
    attackMult: 1.45
  }
};

// 100% Original Anime Chibi Characters (No Copyrighted Assets)
PMB.CHARACTERS = [
  {
    id: 'mikan',
    name: '小橘',
    role: '招财见习巫女',
    accent: '#ff6b35',
    tint: '#fff3e8',
    hairMain: '#ff8a3d',
    hairShade: '#d95716',
    eyeColor: '#b45309',
    outfitMain: '#ffffff',
    outfitSub: '#ef4444',
    accessory: 'cat_bell',
    voicePitch: 1.18,
    quotes: {
      idle: '叮当叮当~ 零用钱都到碗里来！',
      combo: '哇塞！连击大丰收，发财啦！',
      danger: '呜哇！硬币快压到头顶了啦！',
      win: '耶~ 今晚可以加一份鲷鱼烧啦！',
      lose: '呜呜，零用钱全飞走了…下次赢回来！'
    }
  },
  {
    id: 'lilu',
    name: '莉露',
    role: '星辉小魔女',
    accent: '#8b5cf6',
    tint: '#f4eeff',
    hairMain: '#a78bfa',
    hairShade: '#6d28d9',
    eyeColor: '#5b21b6',
    outfitMain: '#312e81',
    outfitSub: '#facc15',
    accessory: 'witch_hat',
    voicePitch: 1.32,
    quotes: {
      idle: '星尘汇聚！看我用魔法连锁消除~',
      combo: '星辉共鸣！吃我这记超级连锁！',
      danger: '魔力透支啦！快点用升级球救场！',
      win: '哼哼，这就是星辰魔法的实力哟♪',
      lose: '魔杖打结了啦…不算不算！'
    }
  },
  {
    id: 'sota',
    name: '苍太',
    role: '疾风滑板少年',
    accent: '#0284c7',
    tint: '#e8f7ff',
    hairMain: '#38bdf8',
    hairShade: '#0369a1',
    eyeColor: '#075985',
    outfitMain: '#0ea5e9',
    outfitSub: '#facc15',
    accessory: 'goggles',
    voicePitch: 0.92,
    quotes: {
      idle: '手速全开！绝不放过任何一颗硬币！',
      combo: '太爽了！看我这波疾风连消反杀！',
      danger: '糟糕，顶住！我还能拉回来！',
      win: '漂亮！速度与节奏就是胜利的秘诀！',
      lose: '可恶，差一点就翻盘了！再来！'
    }
  },
  {
    id: 'luna',
    name: '露娜',
    role: '甜心烘焙少女',
    accent: '#ec4899',
    tint: '#fff0f7',
    hairMain: '#f9a8d4',
    hairShade: '#db2777',
    eyeColor: '#be185d',
    outfitMain: '#fff1f2',
    outfitSub: '#f472b6',
    accessory: 'beret',
    voicePitch: 1.42,
    quotes: {
      idle: '刚出炉的500大金币，请你品尝哟♪',
      combo: '甜蜜暴击~ 满屏金闪闪太治愈啦！',
      danger: '呀啊！烤箱要溢出来啦，救命！',
      win: '完美烘焙！奖励你一颗黄金马卡龙~',
      lose: '奶油糊了一脸…下次一定加倍奉还！'
    }
  }
];

// Arcade Mode 4-Stage Ladder
PMB.ARCADE_STAGES = [
  { diff: 'easy',   title: '第1关 · 街角小卖部' },
  { diff: 'normal', title: '第2关 · 欢乐游戏厅' },
  { diff: 'hard',   title: '第3关 · 黄金商店街' },
  { diff: 'master', title: '最终关 · 财神殿堂' }
];

// Keybind Presets
PMB.KEY_PRESETS = {
  qq: {
    name: 'QQ经典键位',
    left:  ['ArrowLeft'],
    right: ['ArrowRight'],
    grab:  ['ArrowDown', 'KeyA', 'KeyZ'],
    throw: ['ArrowUp', 'KeyS', 'KeyX'],
    pull:  ['Space', 'KeyD', 'KeyC', 'ShiftLeft', 'ShiftRight'],
    hintHTML: `
      <div><kbd>←</kbd> <kbd>→</kbd> 左右移动角色</div>
      <div><kbd>↓</kbd> / <kbd>A</kbd> 吸取同面额硬币</div>
      <div><kbd>↑</kbd> / <kbd>S</kbd> 放出手里全部硬币</div>
      <div><kbd>Space</kbd> / <kbd>D</kbd> 手动拉下一行</div>
      <div><kbd>P</kbd> / <kbd>Esc</kbd> 暂停游戏</div>
    `
  },
  wasd: {
    name: 'WASD 键位',
    left:  ['KeyA', 'ArrowLeft'],
    right: ['KeyD', 'ArrowRight'],
    grab:  ['KeyS', 'KeyJ', 'ArrowDown'],
    throw: ['KeyW', 'KeyK', 'ArrowUp'],
    pull:  ['Space', 'KeyL', 'ShiftLeft', 'ShiftRight'],
    hintHTML: `
      <div><kbd>A</kbd> <kbd>D</kbd> / <kbd>←</kbd><kbd>→</kbd> 左右移动</div>
      <div><kbd>S</kbd> / <kbd>J</kbd> 吸取同面额硬币</div>
      <div><kbd>W</kbd> / <kbd>K</kbd> 放出手里全部硬币</div>
      <div><kbd>Space</kbd> / <kbd>L</kbd> 手动拉下一行</div>
      <div><kbd>P</kbd> / <kbd>Esc</kbd> 暂停游戏</div>
    `
  }
};

// 版本号与更新日志（按版本倒序排列，新增版本直接追加到数组头部即可）
PMB.APP_VERSION = 'v1.4.0';
PMB.CHANGELOG = [
  {
    version: 'v1.4.0',
    date: '2026-12-24',
    latest: true,
    title: '手感重构与玩家反馈专项优化',
    items: [
      {
        icon: '🎯',
        title: '精准消币连锁检测',
        desc: '仅对打出去落地的硬币触发消币判定；消除后只对受影响的硬币（向上位移或合成/升级变色）进行二次及后续连锁判定，以此类推，不再误扫棋盘其他无关区域。'
      },
      {
        icon: '🚧',
        title: '死亡线碰到即结束',
        desc: '移除旧版 1.55s 宽限倒计时，将死亡线精准对齐至棋盘第 12 格底边；硬币碰线且未触发当列消除即刻结束，彻底解决越线仍不结束的问题。'
      },
      {
        icon: '✨',
        title: 'Combo 提示防遮挡优化',
        desc: '连击徽章、大连锁横幅与飘字改为轻薄通透样式，仅 2 连及以上弹出右上角徽章，提示在弹出后 0.75 秒开始平滑淡出消失（底层 2.35 秒接连击窗口保持不变）。'
      },
      {
        icon: '👆',
        title: '鼠标 / 触屏极简点击操作',
        desc: '统一简化为「点硬币吸取、点硬币下方空白区域放出，自动移位」，按下即零延迟响应；取消易冲突的滑动手势，点击异色硬币仅移动提示、绝不误放。'
      },
      {
        icon: '🏆',
        title: '排行榜信息增强与高分上限解除',
        desc: '全服排行榜新增独立的「模式」与「难度」列（历史无明细数据以「—」正常展示）；云端分数存储升级为 64 位整数，解除原 2000 万分与 500 连击硬截断上限。'
      }
    ]
  },
  {
    version: 'v1.3.0',
    date: '2026-12-24',
    latest: false,
    title: '移动端一屏适配与云端排行上线',
    items: [
      {
        icon: '📱',
        title: '窄屏 / 触屏一屏锁定体验',
        desc: '优化移动端游玩舞台布局，支持 1v1 己方/对手棋盘视角切换、常驻暂停栏与单行迷你实况条。'
      },
      {
        icon: '☁️',
        title: '免登录云存档与全球排行榜',
        desc: '上线 5 维度全服实时排行榜、跨设备同步码与玩家反馈通道；无尽挑战模式新增「刷新硬币自动判消」独立开关。'
      }
    ]
  }
];
