/**
 * 零用钱大作战 · Supabase 云端数据交互模块
 * 使用原生 fetch 直连 Supabase PostgREST RPC，零外部依赖，支持：
 * 1. 零门槛免登录玩家云端档案与同步码跨设备恢复
 * 2. 单局成绩上报与多维度全球排行榜查询
 * 3. 玩家意见反馈提交与基础访问/开局埋点
 */

window.PMB = window.PMB || {};

(function () {
  // Supabase 项目配置（使用公开 publishable key，数据安全由数据库 RLS 与受控 RPC 保障）
  const SUPABASE_URL = 'https://yxcmrdtjbdmjuymsbizx.supabase.co';
  const SUPABASE_KEY = 'sb_publishable_crutyRq5dkyk9tTsomJcQA_JFlY8OZF';
  const REQUEST_TIMEOUT_MS = 10000;

  // 生成易读且高熵的本地云同步码（避开易混淆字符 0/O/1/I）
  function generateSyncToken() {
    const alphabet = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
    const bytes = new Uint8Array(12);
    if (window.crypto && window.crypto.getRandomValues) {
      window.crypto.getRandomValues(bytes);
    } else {
      for (let i = 0; i < bytes.length; i++) {
        bytes[i] = Math.floor(Math.random() * 256);
      }
    }
    let raw = '';
    for (let i = 0; i < bytes.length; i++) {
      raw += alphabet[bytes[i] % alphabet.length];
    }
    return `PMB-${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 12)}`;
  }

  // 获取或生成匿名访客 ID（仅用于埋点去重）
  function getVisitorId() {
    const key = 'jacy_visitor_id_v1';
    try {
      let vid = localStorage.getItem(key);
      if (!vid) {
        vid = 'v_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 10);
        localStorage.setItem(key, vid);
      }
      return vid;
    } catch (_) {
      return 'v_ephemeral';
    }
  }

  // 统一调用 Supabase RPC，显性抛出中文错误原因
  async function callRpc(fnName, params = {}) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

    try {
      const resp = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fnName}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: SUPABASE_KEY,
          Authorization: `Bearer ${SUPABASE_KEY}`
        },
        body: JSON.stringify(params),
        signal: controller.signal
      });

      const text = await resp.text();
      let data = null;
      if (text) {
        try {
          data = JSON.parse(text);
        } catch (_) {
          data = text;
        }
      }

      if (!resp.ok) {
        const msg = (data && (data.message || data.hint || data.details)) || `服务返回异常 (${resp.status})`;
        throw new Error(msg);
      }

      return data;
    } catch (err) {
      if (err && err.name === 'AbortError') {
        throw new Error('云端连接超时，请检查网络后重试');
      }
      throw new Error((err && err.message) || '云端连接失败，请稍后重试');
    } finally {
      clearTimeout(timer);
    }
  }

  // 同步玩家云端档案（合并本地与云端较高战绩）
  async function syncProfile(profile) {
    return callRpc('sync_player_profile', {
      p_sync_token: profile.syncToken,
      p_nickname: profile.nickname,
      p_favorite_char: profile.favoriteChar || 'mikan',
      p_best_score: Number(profile.bestScore) || 0,
      p_max_combo: Number(profile.maxCombo) || 0,
      p_wins: Number(profile.wins) || 0,
      p_arcade_clears: Number(profile.arcadeClears) || 0,
      p_settings: profile.settings || {}
    });
  }

  // 通过同步码跨设备恢复云端存档
  async function restoreByToken(syncToken) {
    return callRpc('restore_player_by_token', {
      p_sync_token: syncToken
    });
  }

  // 提交单局成绩并获取实时排名
  async function submitMatchResult(payload) {
    return callRpc('submit_match_result', {
      p_sync_token: payload.syncToken,
      p_nickname: payload.nickname,
      p_mode: payload.mode,
      p_difficulty: payload.difficulty,
      p_character_id: payload.characterId,
      p_score: Math.round(Number(payload.score) || 0),
      p_max_combo: Math.round(Number(payload.maxCombo) || 0),
      p_total_cleared: Math.round(Number(payload.totalCleared) || 0),
      p_duration_sec: Math.round(Number(payload.durationSec) || 0),
      p_won: Boolean(payload.won),
      p_arcade_cleared: Boolean(payload.arcadeCleared),
      p_settings: payload.settings || {}
    });
  }

  // 查询全球排行榜（overall | endless | combo | arcade | wins）
  async function getLeaderboard(category = 'overall', limit = 20) {
    const rows = await callRpc('get_leaderboard', {
      p_category: category,
      p_limit: limit
    });
    return Array.isArray(rows) ? rows : [];
  }

  // 提交玩家反馈与建议
  async function submitFeedback(payload) {
    return callRpc('submit_feedback', {
      p_sync_token: payload.syncToken || null,
      p_nickname: payload.nickname || '匿名玩家',
      p_category: payload.category || 'suggestion',
      p_content: payload.content || '',
      p_contact: payload.contact || null,
      p_page_context: payload.pageContext || 'coincombat'
    });
  }

  // 上报页面访问或开局埋点（不阻塞核心游玩流程）
  async function trackEvent(eventType, target) {
    try {
      await callRpc('track_site_event', {
        p_site: 'coincombat',
        p_event_type: eventType,
        p_target: target,
        p_referrer: document.referrer ? document.referrer.slice(0, 200) : null,
        p_visitor_id: getVisitorId()
      });
    } catch (_) {
      // 埋点失败不干扰玩家正常游戏
    }
  }

  PMB.Cloud = {
    generateSyncToken,
    syncProfile,
    restoreByToken,
    submitMatchResult,
    getLeaderboard,
    submitFeedback,
    trackEvent
  };
})();
