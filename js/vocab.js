/**
 * vocab.js - 词汇系统 + SRS（简化 SM-2）间隔复习引擎
 */
const Vocab = {
  _state: {
    reviewQueue: [],
    currentIdx: 0,
    stats: { total: 0, due: 0, mastered: 0 }
  },

  /** SRS 间隔配置（天） */
  INTERVALS: [1, 3, 7, 14, 30],

  init() {
    document.getElementById('vocab-forgot').addEventListener('click', () => {
      this.answer(false);
    });
    document.getElementById('vocab-remember').addEventListener('click', () => {
      this.answer(true);
    });
  },

  /** 获取待复习词汇 */
  async getDueWords() {
    const all = await DB.getAll(DB.STORES.vocabulary);
    const now = Date.now();
    return all.filter(w => w.nextReview <= now);
  },

  /** 获取所有词汇统计 */
  async getStats() {
    const all = await DB.getAll(DB.STORES.vocabulary);
    const now = Date.now();
    const due = all.filter(w => w.nextReview <= now);
    const mastered = all.filter(w => w.level >= 4);
    return {
      total: all.length,
      due: due.length,
      mastered: mastered.length,
      all
    };
  },

  /** 开始复习 */
  async startReview() {
    const due = await this.getDueWords();
    this._state.reviewQueue = this._shuffle(due);
    this._state.currentIdx = 0;
    this._state.stats = await this.getStats();
    this._showStats();
    this._showCurrentCard();
  },

  /** 显示当前卡片 */
  async _showCurrentCard() {
    const { reviewQueue, currentIdx } = this._state;
    const area = document.getElementById('vocab-review-area');

    if (!reviewQueue.length || currentIdx >= reviewQueue.length) {
      area.innerHTML = `
        <div class="vocab-card" style="text-align:center;padding:40px 20px;">
          <div style="font-size:40px;margin-bottom:12px;">🎉</div>
          <div style="font-size:18px;font-weight:600;margin-bottom:8px;">所有词汇已复习完毕！</div>
          <div style="font-size:14px;color:var(--text-muted);margin-bottom:16px;">
            已掌握 ${this._state.stats.mastered} / ${this._state.stats.total} 个词汇
          </div>
          <button class="btn-icon" onclick="Vocab.startReview()">🔄 重新复习</button>
        </div>
      `;
      return;
    }

    const word = reviewQueue[currentIdx];
    const phonetic = word.phonetic || '';
    const def = word.definition || '加载中...';
    const sample = word.sample || '';

    // 如无缓存释义，异步获取
    if (!word.definition && !word._fetching) {
      word._fetching = true;
      this._fetchDefinition(word.word).then(defData => {
        word.phonetic = defData.phonetic;
        word.definition = defData.definition;
        word.sample = defData.sample;
        DB.put(DB.STORES.vocabulary, word);
        this._showCurrentCard();
      });
    }

    document.getElementById('vocab-word').textContent = word.word;
    document.getElementById('vocab-phonetic').textContent = phonetic;
    document.getElementById('vocab-def').textContent = def;
    document.getElementById('vocab-sample').textContent = sample;

    this._showStats();
  },

  /** 答题 */
  async answer(correct) {
    const { reviewQueue, currentIdx } = this._state;
    if (currentIdx >= reviewQueue.length) return;

    const word = reviewQueue[currentIdx];
    if (correct) {
      word.level = Math.min(word.level + 1, this.INTERVALS.length);
    } else {
      word.level = Math.max(0, word.level - 1);
    }

    const interval = this.INTERVALS[Math.min(word.level, this.INTERVALS.length - 1)];
    word.nextReview = Date.now() + interval * 24 * 60 * 60 * 1000;
    word.lastReview = Date.now();
    word.reviewCount = (word.reviewCount || 0) + 1;

    await DB.put(DB.STORES.vocabulary, word);

    // 记录进度
    await DB.put(DB.STORES.progress, {
      type: 'vocab-review',
      word: word.word,
      correct,
      level: word.level,
      date: new Date().toISOString().split('T')[0],
      timestamp: Date.now()
    });

    this._state.currentIdx++;
    this._state.stats = await this.getStats();
    this._showCurrentCard();
  },

  /** 添加生词 */
  async addWord(word, context = '') {
    if (!word || word.length < 2) return false;
    const key = word.toLowerCase().trim();

    const existing = await DB.get(DB.STORES.vocabulary, key);
    if (existing) return false; // 已存在

    const entry = {
      word: key,
      level: 0,
      nextReview: Date.now(), // 立即复习
      lastReview: 0,
      reviewCount: 0,
      addedAt: Date.now(),
      phonetic: '',
      definition: '',
      sample: context,
      context
    };

    await DB.put(DB.STORES.vocabulary, entry);

    // 异步获取释义
    this._fetchDefinition(key).then(defData => {
      entry.phonetic = defData.phonetic;
      entry.definition = defData.definition;
      entry.sample = defData.sample || context;
      DB.put(DB.STORES.vocabulary, entry);
    });

    return true;
  },

  /** 从文章批量添加生词 */
  async addFromArticle(articleId) {
    const article = await DB.get(DB.STORES.articles, articleId);
    if (!article || !article.vocabulary) return 0;

    let count = 0;
    for (const word of article.vocabulary) {
      const added = await this.addWord(word, article.sentences[0] || '');
      if (added) count++;
    }
    return count;
  },

  /** 从词典 API 获取释义 */
  async _fetchDefinition(word) {
    try {
      const resp = await fetch(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(word)}`);
      if (!resp.ok) throw new Error('Not found');
      const data = await resp.json();
      const entry = data[0];
      const phonetic = entry.phonetic || (entry.phonetics && entry.phonetics[0]?.text) || '';
      const meaning = entry.meanings?.[0];
      const def = meaning?.definitions?.[0]?.definition || '';
      const sample = meaning?.definitions?.[0]?.example || '';
      return { phonetic, definition: def, sample };
    } catch (e) {
      return { phonetic: '', definition: '[释义获取失败]', sample: '' };
    }
  },

  /** 显示词汇列表 */
  async showVocabList() {
    const all = await DB.getAll(DB.STORES.vocabulary);
    const container = document.getElementById('vocab-list');
    if (!all.length) {
      container.innerHTML = '<p style="color:var(--text-muted);font-size:14px;">还没有生词，从文章中学习后自动添加</p>';
      return;
    }
    container.innerHTML = all
      .sort((a, b) => a.nextReview - b.nextReview)
      .map(w => {
        const due = w.nextReview <= Date.now();
        const levelLabel = ['新词', '初级', '熟悉', '巩固', '掌握', '精通'][Math.min(w.level, 5)];
        return `<span class="vocab-tag${due ? '' : ''}" style="${due ? 'border-color:var(--accent);color:var(--accent);' : ''}">${w.word} (${levelLabel})</span>`;
      }).join('');
  },

  /** 显示统计 */
  async _showStats() {
    const { stats } = this._state;
    document.getElementById('vocab-stats').textContent =
      `📊 总量 ${stats.total} | 待复习 ${stats.due} | 已掌握 ${stats.mastered}`;
    this.showVocabList();
  },

  _shuffle(arr) {
    const a = [...arr];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  },

  /** 获取今日待复习数（供 reminder 调用） */
  async getDueCount() {
    const due = await this.getDueWords();
    return due.length;
  }
};
