/**
 * reader.js - 读模式：句子导航 + 字体调整 + 隐藏单词
 */
const Reader = {
  _state: {
    article: null,
    sentences: [],
    currentIdx: 0,
    fontSize: 17,
    hideMode: false   // 隐藏单词模式
  },

  init() {
    // 字体大小
    document.getElementById('font-dec').addEventListener('click', () => {
      this._state.fontSize = Math.max(14, this._state.fontSize - 2);
      this._applyFontSize();
    });
    document.getElementById('font-inc').addEventListener('click', () => {
      this._state.fontSize = Math.min(28, this._state.fontSize + 2);
      this._applyFontSize();
    });

    // 导航
    document.getElementById('read-prev').addEventListener('click', () => {
      this.navigate(-1);
    });
    document.getElementById('read-next').addEventListener('click', () => {
      this.navigate(1);
    });

    // 长按/双击切换隐藏模式
    const content = document.getElementById('reader-content');
    content.addEventListener('dblclick', () => {
      this._state.hideMode = !this._state.hideMode;
      this._renderSentences();
    });

    // 文章选择
    document.getElementById('read-article-select').addEventListener('change', e => {
      this.loadArticle(e.target.value);
    });
  },

  /** 加载文章（支持 ID 或文章对象） */
  async loadArticle(input) {
    if (!input) return;
    let article;
    if (typeof input === 'string') {
      article = await DB.get(DB.STORES.articles, input);
    } else {
      article = input;
    }
    if (!article) return;

    this._state.article = article;
    this._state.sentences = article.sentences;
    this._state.currentIdx = 0;
    this._renderSentences();
  },

  /** 渲染句子 */
  _renderSentences() {
    const { sentences, currentIdx, hideMode } = this._state;
    if (!sentences.length) return;

    const container = document.getElementById('reader-content');
    container.innerHTML = sentences.map((s, i) => {
      const isActive = i === currentIdx;
      const words = s.split(/\s+/).filter(w => w.length > 0);
      let html;
      if (hideMode && !isActive) {
        // 隐藏模式：只显示首字母
        html = words.map(w =>
          `<span class="word" style="display:inline">${w[0] || ''}${'_'.repeat(Math.max(0, w.length - 1))}</span>`
        ).join(' ');
      } else {
        html = words.map(w =>
          `<span class="word" style="display:inline">${w}</span>`
        ).join(' ');
      }
      return `<span class="sentence${isActive ? ' active' : ''}" data-idx="${i}">${html}</span> `;
    }).join('');

    // 点击跳转
    container.querySelectorAll('.sentence').forEach(el => {
      el.addEventListener('click', () => {
        this._state.currentIdx = parseInt(el.dataset.idx);
        this._renderSentences();
      });
    });

    this._updateProgress();

    // 滚动到当前句
    const activeEl = container.querySelector('.sentence.active');
    if (activeEl) {
      activeEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  },

  /** 导航 */
  navigate(delta) {
    const { sentences } = this._state;
    if (!sentences.length) return;
    this._state.currentIdx = Math.max(0, Math.min(sentences.length - 1, this._state.currentIdx + delta));
    this._renderSentences();
  },

  /** 更新进度 */
  _updateProgress() {
    const { sentences, currentIdx } = this._state;
    document.getElementById('read-progress').textContent =
      `${currentIdx + 1}/${sentences.length}`;
  },

  /** 应用字体大小 */
  _applyFontSize() {
    document.getElementById('reader-content').style.fontSize = `${this._state.fontSize}px`;
  },

  /** 键盘支持 */
  handleKey(e) {
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') this.navigate(1);
    if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') this.navigate(-1);
  },

  /** 填充文章选择 */
  async populateArticles() {
    const articles = await Fetcher.getArticles();
    const sel = document.getElementById('read-article-select');
    sel.innerHTML = articles.map(a =>
      `<option value="${a.id}">${a.title}</option>`
    ).join('');
  }
};
