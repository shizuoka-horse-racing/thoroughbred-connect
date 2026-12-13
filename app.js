/**
 * 競馬リンクゴルフ (Thoroughbred Wikipedia Golf)
 * フロントエンド完結型 静的Webアプリケーション
 * 
 * 日本語版Wikipedia MediaWiki API（action=query, origin=*）のみを利用。
 */

(() => {
  'use strict';

  // ==========================================================================
  // 定数・設定
  // ==========================================================================
  const WIKI_API_URL = 'https://ja.wikipedia.org/w/api.php';
  const CACHE_PREFIX = 'tc_golf_';
  const CACHE_EXPIRE_MS = 1000 * 60 * 60 * 24 * 7; // 7日間有効
  const MAX_LINK_PAGES = 3; // plcontinue追跡回数上限（最大約1500件取得して50音偏りを防止）
  const BATCH_CAT_SIZE = 50; // prop=categoriesの1回あたりタイトル数上限

// プリセット課題データ（厳選3問）
  const PRESET_TASKS = [
    {
      id: 'pre-1',
      difficulty: 'beginner',
      difficultyLabel: '初級',
      title: '初級レベル',
      start: 'イクイノックス',
      goal: '福永祐一',
      par: 2,
      desc: '令和の世界最強馬からライバルの騎手へ。'
    },
    {
      id: 'pre-2',
      difficulty: 'intermediate',
      difficultyLabel: '中級',
      title: '中級レベル',
      start: 'オジュウチョウサン',
      goal: 'ハルウララ',
      par: 3,
      desc: '障害界の絶対王者と、地方競馬で愛された負け組の星。'
    },
    {
      id: 'pre-3',
      difficulty: 'advanced',
      difficultyLabel: '上級',
      title: '上級レベル',
      start: 'ハイセイコー',
      goal: 'ウシュバテソーロ',
      par: 4,
      desc: '半世紀の時と芝・ダートの垣根を超えて。'
    }
  ];
  // ランダム課題用候補プール（競走馬・種牡馬限定）
  const RANDOM_CANDIDATE_POOL = [
    // 2020年代
    'イクイノックス',
    'ドウデュース',
    'リバティアイランド',
    'タイトルホルダー',
    'コントレイル (競走馬)',
    'デアリングタクト',
    'エフフォーリア',
    'ソダシ',
    'パンサラッサ',
    'ウシュバテソーロ',
    'レモンポップ',
    'スターズオンアース',
    'ソングライン (競走馬)',

    // 2010年代
    'アーモンドアイ',
    'キタサンブラック',
    'オルフェーヴル',
    'ゴールドシップ',
    'ジェンティルドンナ',
    'ロードカナロア',
    'モーリス (競走馬)',
    'オジュウチョウサン',
    'グランアレグリア',
    'クロノジェネシス',
    'リスグラシュー',
    'ジャスタウェイ',
    'ドゥラメンテ',
    'ラブズオンリーユー',
    'ラッキーライラック',
    'コパノリッキー',

    // 2000年代
    'ディープインパクト',
    'ウオッカ (競走馬)',
    'ダイワスカーレット',
    'キングカメハメハ',
    'ブエナビスタ (競走馬)',
    'エルコンドルパサー',
    'ステイゴールド',
    'ハーツクライ',
    'アグネスタキオン',
    'クロフネ',
    'ハルウララ',
    'メイショウサムソン',
    'ゼンノロブロイ',
    'シンボリクリスエス',
    'ヴィクトワールピサ',

    // 1990年代
    'トウカイテイオー',
    'ナリタブライアン',
    'サイレンススズカ',
    'スペシャルウィーク',
    'グラスワンダー',
    'メジロマックイーン',
    'ライスシャワー',
    'タイキシャトル',
    'エアグルーヴ',
    'テイエムオペラオー',
    'マヤノトップガン',
    'ミホノブルボン',

    // 1970〜80年代・大種牡馬
    'オグリキャップ',
    'シンボリルドルフ',
    'ミスターシービー',
    'タマモクロス',
    'ハイセイコー',
    'テンポイント',
    'シンザン',
    'サンデーサイレンス',
    'ノーザンテースト'
  ];


  // 競馬判定用キーワード＆正規表現
  const RE_HORSE = /(競走馬|サラブレッド|種牡馬|繁殖牝馬|せん馬|牡馬|牝馬|幼駒|アングロアラブ)/;
  const RE_RACE = /(競馬の競走|重賞|GI競走|GII競走|GIII競走|クラシック|ステークス|カップ|賞|記念|優駿|記念競走|ダービー|オークス)/;
  const RE_PERSON = /(騎手|調教師|競馬関係者|馬主|生産者|調教助手|厩務員|競馬評論家|実況アナウンサー)/;
  const RE_OTHER = /(競馬場|競馬|日本中央競馬会|JRA|地方競馬|厩舎|牧場|血統|毛色)/;

  // 一般語（競馬と関連が薄く、ブーストを下げるための判定）
  const RE_GENERIC = /^([0-9]{1,4}年|[0-9]{1,2}月[0-9]{1,2}日|日本|東京都|アメリカ合衆国|イギリス|フランス|テレビ|ラジオ|新聞|会社|駅)$/;

  // ==========================================================================
  // ゲーム状態管理 (State)
  // ==========================================================================
  const state = {
    startTitle: '',
    goalTitle: '',
    currentTitle: '',
    path: [],           // 通過ルート文字列配列 ['A', 'B', 'C']
    strokes: 0,         // 打数
    isCleared: false,   // クリア状態
    isLoading: false,   // 通信中
    currentLinks: [],   // 現在表示中のリンクオブジェクト配列 { title, categoryType, score }
    filterKeyword: '',  // 検索窓キーワード
    filterCategory: 'all', // all | horse | race | person | other
    sortOrder: 'score', // score | alpha
    displayLimit: 100,  // 表示上限数 (数値 or 'all')
    renderedCount: 0,   // 現在DOMに描画されている件数
    memoryCache: new Map() // メモリ内APIレスポンスキャッシュ
  };

  // ==========================================================================
  // DOM要素参照
  // ==========================================================================
  const dom = {
    // パネル
    setupPanel: document.getElementById('setup-panel'),
    gamePanel: document.getElementById('game-panel'),

    // タブ
    tabBtns: document.querySelectorAll('.tab-btn'),
    tabPanes: document.querySelectorAll('.tab-pane'),

    // プリセット
    presetList: document.getElementById('preset-list'),
    difficultyRadios: document.querySelectorAll('input[name="difficulty"]'),

    // ランダム
    randomStartText: document.getElementById('random-start-text'),
    randomGoalText: document.getElementById('random-goal-text'),
    btnDrawRandom: document.getElementById('btn-draw-random'),
    btnStartRandom: document.getElementById('btn-start-random'),

    // 自由課題
    customForm: document.getElementById('custom-form'),
    customStartInput: document.getElementById('custom-start-input'),
    customGoalInput: document.getElementById('custom-goal-input'),
    btnSwapCustom: document.getElementById('btn-swap-custom'),
    btnRandomizeCustomInputs: document.getElementById('btn-randomize-custom-inputs'),
    customValidationMsg: document.getElementById('custom-validation-msg'),
    startSuggestions: document.getElementById('start-suggestions'),
    goalSuggestions: document.getElementById('goal-suggestions'),

    // ゲームHUD
    hudStartTitle: document.getElementById('hud-start-title'),
    hudGoalTitle: document.getElementById('hud-goal-title'),
    hudStrokes: document.getElementById('hud-strokes'),
    hudCurrentTitle: document.getElementById('hud-current-title'),
    btnOpenWikiExternal: document.getElementById('btn-open-wiki-external'),
    historyBreadcrumb: document.getElementById('history-breadcrumb'),
    historyCount: document.getElementById('history-count'),
    btnResetGame: document.getElementById('btn-reset-game'),
    btnChangeTask: document.getElementById('btn-change-task'),

    // リンク一覧
    linksCountBadge: document.getElementById('links-count-badge'),
    linksSearchInput: document.getElementById('links-search-input'),
    btnClearSearch: document.getElementById('btn-clear-search'),
    filterChips: document.querySelectorAll('.filter-chip'),
    sortSelect: document.getElementById('sort-select'),
    limitSelect: document.getElementById('limit-select'),
    linksLoading: document.getElementById('links-loading'),
    loadingMsg: document.getElementById('loading-msg'),
    linksEmpty: document.getElementById('links-empty'),
    btnRetryFetch: document.getElementById('btn-retry-fetch'),
    linksGrid: document.getElementById('links-grid'),
    linksMoreContainer: document.getElementById('links-more-container'),
    btnLoadMore: document.getElementById('btn-load-more'),
    moreCount: document.getElementById('more-count'),

    // クリアモーダル
    clearModal: document.getElementById('clear-modal'),
    clearStrokes: document.getElementById('clear-strokes'),
    clearHops: document.getElementById('clear-hops'),
    clearRank: document.getElementById('clear-rank'),
    clearRankTitle: document.getElementById('clear-rank-title'),
    clearRoutePath: document.getElementById('clear-route-path'),
    shareTextArea: document.getElementById('share-text-area'),
    btnCopyShare: document.getElementById('btn-copy-share'),
    btnXShare: document.getElementById('btn-x-share'),
    copySuccessToast: document.getElementById('copy-success-toast'),
    btnPlayAgain: document.getElementById('btn-play-again'),
    btnNewGame: document.getElementById('btn-new-game'),

    // ルール・ライセンスモーダル
    howToModal: document.getElementById('how-to-modal'),
    licenseModal: document.getElementById('license-modal'),
    btnHowToPlay: document.getElementById('btn-how-to-play'),
    btnLicenseInfo: document.getElementById('btn-license-info')
  };

  // ==========================================================================
  // キャッシュ機構 (Memory & localStorage)
  // ==========================================================================
  const CacheManager = {
    get(key) {
      // 1. メモリキャッシュ
      if (state.memoryCache.has(key)) {
        return state.memoryCache.get(key);
      }
      // 2. localStorageキャッシュ
      try {
        const itemStr = localStorage.getItem(CACHE_PREFIX + key);
        if (!itemStr) return null;
        const item = JSON.parse(itemStr);
        if (Date.now() > item.expiry) {
          localStorage.removeItem(CACHE_PREFIX + key);
          return null;
        }
        state.memoryCache.set(key, item.data);
        return item.data;
      } catch (e) {
        console.warn('Cache read error:', e);
        return null;
      }
    },

    set(key, data) {
      state.memoryCache.set(key, data);
      try {
        const item = {
          data,
          expiry: Date.now() + CACHE_EXPIRE_MS
        };
        localStorage.setItem(CACHE_PREFIX + key, JSON.stringify(item));
      } catch (e) {
        // 容量超過等の例外時は古いキャッシュをクリア
        console.warn('Cache write warning, clearing old items:', e);
        this.prune();
      }
    },

    prune() {
      try {
        const keysToRemove = [];
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i);
          if (k && k.startsWith(CACHE_PREFIX)) {
            keysToRemove.push(k);
          }
        }
        // 半分ほど削除
        keysToRemove.slice(0, Math.ceil(keysToRemove.length / 2)).forEach(k => {
          localStorage.removeItem(k);
        });
      } catch (err) {
        // ignore
      }
    }
  };

  // ==========================================================================
  // MediaWiki API クライアント
  // ==========================================================================
  const WikiAPI = {
    /**
     * 汎用fetchラッパー
     */
    async request(params) {
      const url = new URL(WIKI_API_URL);
      url.searchParams.set('format', 'json');
      url.searchParams.set('origin', '*');
      for (const [key, value] of Object.entries(params)) {
        url.searchParams.set(key, value);
      }

      const res = await fetch(url.toString(), {
        headers: {
          'Accept': 'application/json'
        }
      });
      if (!res.ok) {
        throw new Error(`MediaWiki API 通信エラー (${res.status})`);
      }
      return await res.json();
    },

    /**
     * 記事の実在確認とリダイレクト正規化
     */
    async normalizeAndValidateTitle(title) {
      const cleanTitle = title.trim();
      if (!cleanTitle) return null;

      const cacheKey = `norm_${cleanTitle}`;
      const cached = CacheManager.get(cacheKey);
      if (cached) return cached;

      const data = await this.request({
        action: 'query',
        titles: cleanTitle,
        redirects: '1'
      });

      const pages = data?.query?.pages;
      if (!pages) return null;

      const pageKey = Object.keys(pages)[0];
      if (pageKey === '-1' || !pages[pageKey]) {
        return null; // 存在しない
      }

      const page = pages[pageKey];
      if (page.missing !== undefined) {
        return null; // 存在しない
      }

      const normalizedTitle = page.title;
      CacheManager.set(cacheKey, normalizedTitle);
      return normalizedTitle;
    },

    /**
     * 記事内リンク取得（plcontinueを追跡して50音偏りを軽減）
     */
    async getPageLinks(title) {
      const cacheKey = `links_${title}`;
      const cached = CacheManager.get(cacheKey);
      if (cached) return cached;

      const allLinks = [];
      let plcontinue = null;
      let pageCount = 0;

      while (pageCount < MAX_LINK_PAGES) {
        pageCount++;
        const params = {
          action: 'query',
          titles: title,
          prop: 'links',
          plnamespace: '0', // 記事名前空間のみ
          pllimit: '500',
          redirects: '1'
        };
        if (plcontinue) {
          params.plcontinue = plcontinue;
        }

        const data = await this.request(params);
        const pages = data?.query?.pages;
        if (!pages) break;

        const pageKey = Object.keys(pages)[0];
        const page = pages[pageKey];
        if (page?.links) {
          for (const l of page.links) {
            allLinks.push(l.title);
          }
        }

        // 次のページがあるか
        if (data.continue?.plcontinue) {
          plcontinue = data.continue.plcontinue;
        } else {
          break; // 全件取得完了
        }
      }

      // 重複除去
      const uniqueLinks = Array.from(new Set(allLinks));
      CacheManager.set(cacheKey, uniqueLinks);
      return uniqueLinks;
    },

    /**
     * 候補タイトルのカテゴリをバッチ取得
     */
    async getBatchCategories(titles) {
      if (!titles.length) return {};

      const result = {};
      const titlesToFetch = [];

      // キャッシュ確認
      for (const t of titles) {
        const cached = CacheManager.get(`cat_${t}`);
        if (cached) {
          result[t] = cached;
        } else {
          titlesToFetch.push(t);
        }
      }

      if (!titlesToFetch.length) return result;

      // BATCH_CAT_SIZE 単位で分割リクエスト
      for (let i = 0; i < titlesToFetch.length; i += BATCH_CAT_SIZE) {
        const batch = titlesToFetch.slice(i, i + BATCH_CAT_SIZE);
        try {
          const data = await this.request({
            action: 'query',
            titles: batch.join('|'),
            prop: 'categories',
            cllimit: '50',
            redirects: '1'
          });

          const pages = data?.query?.pages;
          if (pages) {
            for (const p of Object.values(pages)) {
              const cats = p.categories ? p.categories.map(c => c.title.replace(/^カテゴリ:/, '')) : [];
              result[p.title] = cats;
              CacheManager.set(`cat_${p.title}`, cats);
            }
          }
        } catch (e) {
          console.warn('Batch categories fetch failed for batch:', e);
        }
      }

      return result;
    },

    /**
     * 入力補完候補検索（opensearch）
     */
    async searchSuggestions(term) {
      if (!term || term.length < 1) return [];
      try {
        const data = await this.request({
          action: 'opensearch',
          search: term,
          limit: '10',
          namespace: '0'
        });
        return Array.isArray(data[1]) ? data[1] : [];
      } catch (e) {
        return [];
      }
    }
  };

  // ==========================================================================
  // カテゴリ判定・スコアリング・ソート
  // ==========================================================================
  const CategoryClassifier = {
    /**
     * タイトル名とカテゴリ一覧から種別と競馬関連スコアを算出
     */
    classify(title, categories = []) {
      const allText = [title, ...categories].join(' ');
      let type = 'other';
      let score = 0;

      // 1. カテゴリおよびテキストによる種別判定
      if (RE_HORSE.test(allText)) {
        type = 'horse';
        score += 50;
      } else if (RE_RACE.test(allText)) {
        type = 'race';
        score += 45;
      } else if (RE_PERSON.test(allText)) {
        type = 'person';
        score += 40;
      } else if (RE_OTHER.test(allText)) {
        type = 'other';
        score += 30;
      } else {
        type = 'other';
        score += 5;
      }

      // 2. 競馬関連カテゴリ数によるブースト
      const horseCats = categories.filter(c => RE_HORSE.test(c) || RE_RACE.test(c) || RE_PERSON.test(c) || RE_OTHER.test(c));
      score += horseCats.length * 10;

      // 3. タイトルのキーワードブースト
      if (RE_RACE.test(title)) score += 15;
      if (RE_HORSE.test(title)) score += 15;
      if (title.includes('競馬')) score += 10;

      // 4. 一般語（年号・地名・一般名詞等）の減点
      if (RE_GENERIC.test(title)) {
        score -= 25;
      }

      return { type, score };
    }
  };

  // ==========================================================================
  // UI制御・イベントハンドラ
  // ==========================================================================
  const UI = {
    init() {
      this.bindEvents();
      this.renderPresetList('beginner');
      this.drawRandomPreview();
    },

    bindEvents() {
      // タブ切り替え
      dom.tabBtns.forEach(btn => {
        btn.addEventListener('click', () => {
          const target = btn.dataset.tab;
          dom.tabBtns.forEach(b => {
            b.classList.remove('active');
            b.setAttribute('aria-selected', 'false');
          });
          dom.tabPanes.forEach(p => p.classList.remove('active'));

          btn.classList.add('active');
          btn.setAttribute('aria-selected', 'true');
          const activePane = document.getElementById(`tab-${target}`);
          if (activePane) activePane.classList.add('active');
        });
      });

      // プリセット難易度ラジオ
      dom.difficultyRadios.forEach(radio => {
        radio.addEventListener('change', (e) => {
          this.renderPresetList(e.target.value);
        });
      });

      // ランダム抽選ボタン
      dom.btnDrawRandom.addEventListener('click', () => {
        this.drawRandomPreview();
      });

      // ランダム即開始ボタン
      dom.btnStartRandom.addEventListener('click', () => {
        const start = dom.randomStartText.textContent;
        const goal = dom.randomGoalText.textContent;
        Game.start(start, goal);
      });

      // 自由課題 - 入力補完 (<datalist>)
      const setupSuggestions = (inputElem, datalistElem) => {
        let debounceTimer = null;
        inputElem.addEventListener('input', () => {
          clearTimeout(debounceTimer);
          const val = inputElem.value.trim();
          if (val.length < 1) {
            datalistElem.innerHTML = '';
            return;
          }
          debounceTimer = setTimeout(async () => {
            const list = await WikiAPI.searchSuggestions(val);
            datalistElem.innerHTML = list.map(item => `<option value="${this.escapeHtml(item)}"></option>`).join('');
          }, 250);
        });
      };
      setupSuggestions(dom.customStartInput, dom.startSuggestions);
      setupSuggestions(dom.customGoalInput, dom.goalSuggestions);

      // 自由課題 - クリアボタン
      document.querySelectorAll('.btn-clear[data-target]').forEach(btn => {
        btn.addEventListener('click', () => {
          const targetId = btn.dataset.target;
          const targetInput = document.getElementById(targetId);
          if (targetInput) {
            targetInput.value = '';
            targetInput.focus();
          }
        });
      });

      // 自由課題 - 入れ替え
      dom.btnSwapCustom.addEventListener('click', () => {
        const temp = dom.customStartInput.value;
        dom.customStartInput.value = dom.customGoalInput.value;
        dom.customGoalInput.value = temp;
      });

      // 自由課題 - ランダム反映
      dom.btnRandomizeCustomInputs.addEventListener('click', () => {
        const [start, goal] = Game.drawTwoRandomCandidates();
        dom.customStartInput.value = start;
        dom.customGoalInput.value = goal;
        dom.customValidationMsg.className = 'validation-msg';
        dom.customValidationMsg.textContent = '';
      });

      // 自由課題 - フォーム送信（実在確認 & リダイレクト解決）
      dom.customForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const rawStart = dom.customStartInput.value.trim();
        const rawGoal = dom.customGoalInput.value.trim();

        if (!rawStart || !rawGoal) {
          this.showCustomValidation('スタート記事とゴール記事の両方を入力してください。', 'error');
          return;
        }

        this.showCustomValidation('Wikipediaの記事実在確認および正規化を行っています...', 'info');

        try {
          const [validStart, validGoal] = await Promise.all([
            WikiAPI.normalizeAndValidateTitle(rawStart),
            WikiAPI.normalizeAndValidateTitle(rawGoal)
          ]);

          if (!validStart) {
            this.showCustomValidation(`スタート記事「${rawStart}」がWikipedia日本語版で見つかりませんでした。`, 'error');
            return;
          }
          if (!validGoal) {
            this.showCustomValidation(`ゴール記事「${rawGoal}」がWikipedia日本語版で見つかりませんでした。`, 'error');
            return;
          }
          if (validStart === validGoal) {
            this.showCustomValidation(`スタートとゴールが同じ記事（「${validStart}」）になっています。異なる記事を指定してください。`, 'error');
            return;
          }

          // フォーム入力欄に正規化後タイトルを反映
          dom.customStartInput.value = validStart;
          dom.customGoalInput.value = validGoal;
          this.showCustomValidation(`記事を確認しました: ${validStart} ➔ ${validGoal}`, 'info');

          // ゲーム開始
          setTimeout(() => {
            dom.customValidationMsg.className = 'validation-msg';
            Game.start(validStart, validGoal);
          }, 300);

        } catch (err) {
          this.showCustomValidation(`確認中にエラーが発生しました: ${err.message}`, 'error');
        }
      });

      // ゲーム内アクション
      dom.btnResetGame.addEventListener('click', () => {
        if (confirm('現在の打数と履歴をリセットして、最初からやり直しますか？')) {
          Game.reset();
        }
      });

      dom.btnChangeTask.addEventListener('click', () => {
        if (state.strokes > 0 && !state.isCleared) {
          if (!confirm('現在のゲームを中断して課題選択に戻りますか？')) {
            return;
          }
        }
        this.showSetupPanel();
      });

      // 検索窓フィルタ
      let searchDebounce = null;
      dom.linksSearchInput.addEventListener('input', () => {
        clearTimeout(searchDebounce);
        searchDebounce = setTimeout(() => {
          state.filterKeyword = dom.linksSearchInput.value.trim().toLowerCase();
          this.applyFiltersAndRender(true);
        }, 150);
      });

      dom.btnClearSearch.addEventListener('click', () => {
        dom.linksSearchInput.value = '';
        state.filterKeyword = '';
        this.applyFiltersAndRender(true);
      });

      // カテゴリチップフィルタ
      dom.filterChips.forEach(chip => {
        chip.addEventListener('click', () => {
          dom.filterChips.forEach(c => c.classList.remove('active'));
          chip.classList.add('active');
          state.filterCategory = chip.dataset.filter;
          this.applyFiltersAndRender(true);
        });
      });

      // 並び順
      dom.sortSelect.addEventListener('change', (e) => {
        state.sortOrder = e.target.value;
        this.applyFiltersAndRender(true);
      });

      // 表示上限
      dom.limitSelect.addEventListener('change', (e) => {
        state.displayLimit = e.target.value === 'all' ? 'all' : parseInt(e.target.value, 10);
        this.applyFiltersAndRender(true);
      });

      // もっと見るボタン
      dom.btnLoadMore.addEventListener('click', () => {
        this.renderNextBatch();
      });

      // エラー再試行
      dom.btnRetryFetch.addEventListener('click', () => {
        Game.navigateTo(state.currentTitle, false);
      });

      // クリアモーダル関連
      dom.btnCopyShare.addEventListener('click', () => {
        this.copyShareText();
      });

      dom.btnXShare.addEventListener('click', () => {
        this.openXShare();
      });

      dom.btnPlayAgain.addEventListener('click', () => {
        dom.clearModal.classList.add('hidden');
        Game.reset();
      });

      dom.btnNewGame.addEventListener('click', () => {
        dom.clearModal.classList.add('hidden');
        this.showSetupPanel();
      });

      // ルール＆ライセンスモーダル開閉
      dom.btnHowToPlay.addEventListener('click', () => {
        dom.howToModal.classList.remove('hidden');
      });

      dom.btnLicenseInfo.addEventListener('click', () => {
        dom.licenseModal.classList.remove('hidden');
      });

      document.querySelectorAll('.btn-close-modal, [data-close]').forEach(btn => {
        btn.addEventListener('click', (e) => {
          const modalId = btn.dataset.close;
          if (modalId) {
            const m = document.getElementById(modalId);
            if (m) m.classList.add('hidden');
          } else {
            const overlay = btn.closest('.modal-overlay');
            if (overlay) overlay.classList.add('hidden');
          }
        });
      });

      // モーダル背景クリックで閉じる
      [dom.howToModal, dom.licenseModal].forEach(modal => {
        modal.addEventListener('click', (e) => {
          if (e.target === modal) {
            modal.classList.add('hidden');
          }
        });
      });
    },

    showCustomValidation(msg, type) {
      dom.customValidationMsg.textContent = msg;
      dom.customValidationMsg.className = `validation-msg ${type}`;
    },

    drawRandomPreview() {
      const [start, goal] = Game.drawTwoRandomCandidates();
      dom.randomStartText.textContent = start;
      dom.randomGoalText.textContent = goal;
    },

    renderPresetList(difficulty) {
      const filtered = PRESET_TASKS.filter(p => p.difficulty === difficulty);
      dom.presetList.innerHTML = filtered.map(task => `
        <div class="preset-card" data-start="${this.escapeHtml(task.start)}" data-goal="${this.escapeHtml(task.goal)}">
          <div class="preset-card-top">
            <span class="preset-tag tag-${task.difficulty}">${task.difficultyLabel}</span>
            <span class="preset-par">想定 Par ${task.par}</span>
          </div>
          <div class="preset-route">
            <div class="preset-node">
              <span class="badge start-badge">START</span>
              <span class="preset-title">${this.escapeHtml(task.start)}</span>
            </div>
            <div class="preset-node">
              <span class="badge goal-badge">GOAL</span>
              <span class="preset-title">${this.escapeHtml(task.goal)}</span>
            </div>
          </div>
          <p class="preset-desc">${this.escapeHtml(task.desc)}</p>
        </div>
      `).join('');

      // クリックで即スタート
      dom.presetList.querySelectorAll('.preset-card').forEach(card => {
        card.addEventListener('click', () => {
          const start = card.dataset.start;
          const goal = card.dataset.goal;
          Game.start(start, goal);
        });
      });
    },

    showSetupPanel() {
      dom.gamePanel.classList.add('hidden');
      dom.setupPanel.classList.remove('hidden');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },

    showGamePanel() {
      dom.setupPanel.classList.add('hidden');
      dom.gamePanel.classList.remove('hidden');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },

    updateHUD() {
      dom.hudStartTitle.textContent = state.startTitle;
      dom.hudGoalTitle.textContent = state.goalTitle;
      dom.hudStrokes.textContent = state.strokes;
      dom.hudCurrentTitle.textContent = state.currentTitle;

      // Wikipedia実ページURL
      dom.btnOpenWikiExternal.href = `https://ja.wikipedia.org/wiki/${encodeURIComponent(state.currentTitle)}`;

      // 履歴ブレッドクラム
      dom.historyCount.textContent = `${state.path.length} 記事`;
      dom.historyBreadcrumb.innerHTML = state.path.map((item, idx) => {
        const isCurrent = idx === state.path.length - 1;
        const arrow = idx > 0 ? `<span class="history-step-arrow">➔</span>` : '';
        return `
          ${arrow}
          <span class="history-item ${isCurrent ? 'current' : ''}">
            ${idx === 0 ? '🏁 ' : ''}${this.escapeHtml(item)}
          </span>
        `;
      }).join('');

      // ブレッドクラムを最新へスクロール
      dom.historyBreadcrumb.scrollLeft = dom.historyBreadcrumb.scrollWidth;
    },

    showLoading(msg = 'Wikipedia APIからリンクを取得中...') {
      dom.loadingMsg.textContent = msg;
      dom.linksLoading.classList.remove('hidden');
      dom.linksGrid.classList.add('hidden');
      dom.linksEmpty.classList.add('hidden');
      dom.linksMoreContainer.classList.add('hidden');
    },

    hideLoading() {
      dom.linksLoading.classList.add('hidden');
      dom.linksGrid.classList.remove('hidden');
    },

    showEmpty(title = 'リンクが見つかりませんでした', desc = '条件に一致するリンクがありません。') {
      dom.linksLoading.classList.add('hidden');
      dom.linksGrid.classList.add('hidden');
      dom.linksMoreContainer.classList.add('hidden');
      dom.linksEmpty.classList.remove('hidden');
      document.getElementById('empty-title').textContent = title;
      document.getElementById('empty-desc').textContent = desc;
      dom.btnRetryFetch.classList.toggle('hidden', title.includes('エラー'));
    },

    /**
     * リンク一覧のフィルタ・ソート・描画
     */
    applyFiltersAndRender(resetPagination = true) {
      let list = state.currentLinks;

      // 1. キーワードフィルタ
      if (state.filterKeyword) {
        list = list.filter(item => item.title.toLowerCase().includes(state.filterKeyword));
      }

      // 2. カテゴリフィルタ
      if (state.filterCategory !== 'all') {
        list = list.filter(item => item.categoryType === state.filterCategory);
      }

      // 3. ソート（ゴール記事は常に先頭）
      list.sort((a, b) => {
        const isGoalA = a.title === state.goalTitle;
        const isGoalB = b.title === state.goalTitle;
        if (isGoalA) return -1;
        if (isGoalB) return 1;

        if (state.sortOrder === 'score') {
          return b.score - a.score || a.title.localeCompare(b.title, 'ja');
        } else {
          return a.title.localeCompare(b.title, 'ja');
        }
      });

      this.filteredList = list;
      dom.linksCountBadge.textContent = `${list.length} 件`;

      if (list.length === 0) {
        this.showEmpty('該当するリンクがありません', '検索キーワードやカテゴリの指定を変更してください。');
        return;
      }

      dom.linksEmpty.classList.add('hidden');
      dom.linksGrid.classList.remove('hidden');

      if (resetPagination) {
        dom.linksGrid.innerHTML = '';
        state.renderedCount = 0;
      }

      this.renderNextBatch();
    },

    renderNextBatch() {
      const list = this.filteredList || [];
      const total = list.length;
      let limit = state.displayLimit === 'all' ? total : state.displayLimit;

      const nextBatch = list.slice(state.renderedCount, state.renderedCount + limit);
      if (!nextBatch.length) {
        dom.linksMoreContainer.classList.add('hidden');
        return;
      }

      const fragment = document.createDocumentFragment();
      nextBatch.forEach(item => {
        const isGoal = item.title === state.goalTitle;
        const card = document.createElement('div');
        card.className = `link-card ${isGoal ? 'is-goal' : ''}`;
        card.setAttribute('role', 'listitem');

        const catLabel = this.getCategoryLabel(item.categoryType);
        const catClass = `cat-${item.categoryType}`;

        card.innerHTML = `
          <div class="link-card-main">
            <span class="link-title">${isGoal ? '🎯 [GOAL!] ' : ''}${this.escapeHtml(item.title)}</span>
            <span class="link-arrow">➔</span>
          </div>
          <div class="link-card-meta">
            <span class="category-tag ${catClass}">${catLabel}</span>
            ${isGoal ? '<span class="badge goal-badge">GOAL!</span>' : ''}
          </div>
        `;

        card.addEventListener('click', () => {
          Game.onLinkClick(item.title);
        });

        fragment.appendChild(card);
      });

      dom.linksGrid.appendChild(fragment);
      state.renderedCount += nextBatch.length;

      // 「さらに表示」ボタンの制御
      const remaining = total - state.renderedCount;
      if (remaining > 0 && state.displayLimit !== 'all') {
        dom.moreCount.textContent = remaining;
        dom.linksMoreContainer.classList.remove('hidden');
      } else {
        dom.linksMoreContainer.classList.add('hidden');
      }
    },

    getCategoryLabel(type) {
      switch (type) {
        case 'horse': return '🐎 馬・血統';
        case 'race': return '🏆 競走・重賞';
        case 'person': return '👤 人物・関係者';
        default: return '🏛 その他';
      }
    },

    /**
     * クリアモーダル表示
     */
    showClearModal() {
      dom.clearStrokes.textContent = state.strokes;
      dom.clearHops.textContent = state.path.length;

      // ランク判定（打数に基づく判定）
      let rank = 'S';
      let title = '伝説の天才騎乗！';
      if (state.strokes === 1) {
        rank = 'EX';
        title = '奇跡の直行ワンストローク！';
      } else if (state.strokes <= 2) {
        rank = 'S';
        title = '完璧な最短ルート！';
      } else if (state.strokes <= 4) {
        rank = 'A';
        title = 'お見事！華麗なゴール！';
      } else if (state.strokes <= 7) {
        rank = 'B';
        title = '粘り勝ちのナイスラン！';
      } else {
        rank = 'C';
        title = '大波乱の激闘クリア！';
      }

      dom.clearRank.textContent = rank;
      dom.clearRankTitle.textContent = title;

      // 通過ルート
      dom.clearRoutePath.innerHTML = state.path.map((step, i) => {
        const isGoal = i === state.path.length - 1;
        const arrow = i > 0 ? ' ➔ ' : '';
        return `${arrow}<strong class="${isGoal ? 'highlight' : ''}">${this.escapeHtml(step)}</strong>`;
      }).join('');

      // 共有テキスト生成
      const routeStr = state.path.join(' ➔ ');
      const shareText = `🏆 競馬リンクゴルフ クリア！\n【お題】${state.startTitle} ➔ ${state.goalTitle}\n【スコア】${state.strokes}打 (${rank}ランク - ${title})\n【ルート】${routeStr}\n#競馬リンクゴルフ #競馬 #Wikipediaゴルフ`;
      dom.shareTextArea.value = shareText;

      dom.clearModal.classList.remove('hidden');
    },

    copyShareText() {
      navigator.clipboard.writeText(dom.shareTextArea.value).then(() => {
        dom.copySuccessToast.classList.remove('hidden');
        setTimeout(() => {
          dom.copySuccessToast.classList.add('hidden');
        }, 2500);
      }).catch(err => {
        alert('クリップボードへのコピーに失敗しました。テキストエリアから手動でコピーしてください。');
      });
    },

    openXShare() {
      const text = encodeURIComponent(dom.shareTextArea.value);
      const url = `https://twitter.com/intent/tweet?text=${text}`;
      window.open(url, '_blank', 'noopener,noreferrer');
    },

    escapeHtml(str) {
      if (!str) return '';
      return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
    }
  };

  // ==========================================================================
  // ゲームロジック
  // ==========================================================================
  // ==========================================================================
  // ページID保持・正規化ヘルパー（表記ゆれ対策）
  // ==========================================================================
  // タイトル -> pageid のキャッシュ
  const pageIdCache = new Map();

  async function resolvePageInfo(title) {
    const cleanTitle = String(title || '').trim();
    if (!cleanTitle) return { title: '', pageid: null };

    const normalizedTitle = await WikiAPI.normalizeAndValidateTitle(cleanTitle) || cleanTitle;
    if (pageIdCache.has(normalizedTitle)) {
      return { title: normalizedTitle, pageid: pageIdCache.get(normalizedTitle) };
    }

    try {
      const data = await WikiAPI.request({
        action: 'query',
        titles: normalizedTitle,
        redirects: '1'
      });
      const pages = data?.query?.pages;
      if (pages) {
        const page = Object.values(pages)[0];
        if (page && page.missing === undefined && page.pageid) {
          pageIdCache.set(normalizedTitle, page.pageid);
          pageIdCache.set(page.title, page.pageid);
          return { title: page.title, pageid: page.pageid };
        }
      }
    } catch (e) {
      console.warn('PageID fetch fallback:', e);
    }

    return { title: normalizedTitle, pageid: null };
  }

  // ==========================================================================
  // ゲームロジック
  // ==========================================================================
  const Game = {
    goalPageId: null,
    normalizedGoalTitle: '',

    /**
     * 絞り込み（検索ワード・カテゴリチップ）をリセット
     * ※ sortOrder（並び順）と displayLimit（表示上限）は維持する
     */
    resetFiltersKeepSort() {
      state.filterKeyword = '';
      state.filterCategory = 'all';

      if (dom.linksSearchInput) {
        dom.linksSearchInput.value = '';
      }
      dom.filterChips.forEach(chip => {
        chip.classList.toggle('active', chip.dataset.filter === 'all');
      });
    },

    /**
     * ランダム候補プールから重複しない2つの記事を抽選
     */
    drawTwoRandomCandidates() {
      const pool = [...RANDOM_CANDIDATE_POOL];
      const idx1 = Math.floor(Math.random() * pool.length);
      const start = pool.splice(idx1, 1)[0];
      const idx2 = Math.floor(Math.random() * pool.length);
      const goal = pool[idx2];
      return [start, goal];
    },

    /**
     * 新しい課題でゲーム開始
     */
    async start(startTitle, goalTitle) {
      const [startInfo, goalInfo] = await Promise.all([
        resolvePageInfo(startTitle),
        resolvePageInfo(goalTitle)
      ]);

      const resolvedStart = startInfo.title || startTitle;
      const resolvedGoal = goalInfo.title || goalTitle;

      state.startTitle = resolvedStart;
      state.goalTitle = resolvedGoal;
      this.normalizedGoalTitle = resolvedGoal;
      this.goalPageId = goalInfo.pageid;

      state.currentTitle = resolvedStart;
      state.path = [resolvedStart];
      state.strokes = 0;
      state.isCleared = false;

      this.resetFiltersKeepSort();

      UI.showGamePanel();
      UI.updateHUD();

      // 初回リンク読み込み
      await this.navigateTo(resolvedStart, false);
    },

    /**
     * リセット（同じお題で最初から）
     */
    async reset() {
      state.currentTitle = state.startTitle;
      state.path = [state.startTitle];
      state.strokes = 0;
      state.isCleared = false;

      this.resetFiltersKeepSort();

      UI.updateHUD();
      await this.navigateTo(state.startTitle, false);
    },

    /**
     * ゴール到達判定（正規化タイトルまたは pageid で一致確認）
     */
    async checkIsGoal(candidateTitle) {
      const targetGoal = this.normalizedGoalTitle || state.goalTitle;
      if (candidateTitle === targetGoal || candidateTitle === state.goalTitle) {
        return true;
      }

      const candidateInfo = await resolvePageInfo(candidateTitle);
      if (this.goalPageId && candidateInfo.pageid && this.goalPageId === candidateInfo.pageid) {
        return true;
      }
      if (candidateInfo.title && targetGoal && candidateInfo.title === targetGoal) {
        return true;
      }
      return false;
    },

    /**
     * リンククリック時の遷移
     */
    async onLinkClick(nextTitle) {
      if (state.isLoading || state.isCleared) return;

      // 次の記事へ進む前に絞り込みをリセット（ソート順は維持）
      this.resetFiltersKeepSort();

      // 打数 +1
      state.strokes++;
      state.path.push(nextTitle);
      state.currentTitle = nextTitle;

      UI.updateHUD();

      // ゴール判定（表記ゆれ・リダイレクト・pageidを考慮）
      const reachedGoal = await this.checkIsGoal(nextTitle);
      if (reachedGoal) {
        state.isCleared = true;
        UI.showClearModal();
        return;
      }

      // 次の記事のリンクを取得
      await this.navigateTo(nextTitle, true);
    },

    /**
     * 記事遷移とリンク一覧の取得・カテゴリ分類
     */
    async navigateTo(title, scrollToTop = true) {
      state.isLoading = true;
      UI.showLoading(`「${title}」のリンクを精査中...`);

      try {
        // 1. Wikipedia APIから記事内リンクを取得（plcontinueで50音偏りを軽減）
        const rawLinks = await WikiAPI.getPageLinks(title);

        if (!rawLinks || rawLinks.length === 0) {
          UI.showEmpty('リンクがありません', 'この記事内には辿れる有効なWikipedia内部リンクがありませんでした。');
          state.isLoading = false;
          return;
        }

        // 2. 候補リンクのうち上位候補やゴール記事のカテゴリ情報をバッチ取得
        const candidateSubset = [];
        if (rawLinks.includes(state.goalTitle)) {
          candidateSubset.push(state.goalTitle);
        }
        for (const l of rawLinks) {
          if (candidateSubset.length >= 80) break;
          if (!candidateSubset.includes(l)) {
            candidateSubset.push(l);
          }
        }

        const categoryMap = await WikiAPI.getBatchCategories(candidateSubset);

        // 3. 各リンクの種別とスコアを計算
        const classifiedLinks = rawLinks.map(linkTitle => {
          const cats = categoryMap[linkTitle] || [];
          const { type, score } = CategoryClassifier.classify(linkTitle, cats);
          return {
            title: linkTitle,
            categoryType: type,
            score
          };
        });

        state.currentLinks = classifiedLinks;
        UI.hideLoading();
        UI.applyFiltersAndRender(true);

        if (scrollToTop) {
          const linksHeader = document.querySelector('.links-card');
          if (linksHeader) {
            linksHeader.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }
        }

      } catch (err) {
        console.error('Fetch error:', err);
        UI.showEmpty('通信エラーが発生しました', 'Wikipedia APIとの通信に失敗しました。通信環境を確認し「再試行」ボタンを押してください。');
      } finally {
        state.isLoading = false;
      }
    }
  };


  // ==========================================================================
  // アプリケーション起動
  // ==========================================================================
  document.addEventListener('DOMContentLoaded', () => {
    UI.init();
  });

})();
