/**
 * listen.js - 听模式：TTS 朗读 + 逐词高亮 + 速度控制
 */
const Listen = {
  /** 当前播放状态 */
  _state: {
    article: null,
    sentenceIndex: 0,
    wordIndex: 0,
    playing: false,
    speed: 1,
    loopSentence: true,   // 单句循环
    utterance: null,
    synth: window.speechSynthesis
  },

  /** 初始化 */
  init() {
    this._state.speed = parseFloat(document.getElementById('listen-speed').value);

    // 速度切换
    document.getElementById('listen-speed').addEventListener('change', e => {
      this._state.speed = parseFloat(e.target.value);
    });

    // 播放/暂停
    document.getElementById('listen-playpause').addEventListener('click', () => {
      this.togglePlayPause();
    });

    // 单句循环
    document.getElementById('listen-loop').addEventListener('click', e => {
      this._state.loopSentence = !this._state.loopSentence;
      e.currentTarget.classList.toggle('active');
    });

    // 文章选择
    document.getElementById('listen-article-select').addEventListener('change', e => {
      this.loadArticle(e.target.value);
    });
  },

  /** 加载文章（支持传入 ID 或文章对象） */
  async loadArticle(input) {
    if (!input) return;
    let article;
    if (typeof input === 'string') {
      article = await DB.get(DB.STORES.articles, input);
    } else {
      article = input; // 直接传入文章对象
    }
    if (!article || !article.sentences || !article.sentences.length) return;

    this.stop();
    this._state.article = article;
    this._state.sentenceIndex = 0;
    this._state.wordIndex = 0;

    // 同步 Select 选择项
    const sel = document.getElementById('listen-article-select');
    if (sel) sel.value = article.id;

    const container = document.getElementById('listen-subtitle');
    container.innerHTML = article.sentences.map((s, i) => {
      const words = s.split(/\s+/).filter(w => w.length > 0);
      return `<div class="sentence${i === 0 ? ' active' : ''}" data-idx="${i}">${
        words.map((w, j) =>
          `<span class="word" data-idx="${j}">${w}</span>`
        ).join(' ')
      }</div>`;
    }).join('');

    this.playCurrentSentence();
  },

  /** 播放当前句子 */
  playCurrentSentence() {
    if (!this._state.article) return;
    const { article, sentenceIndex, speed } = this._state;
    if (sentenceIndex >= article.sentences.length) {
      this.stop();
      return;
    }

    const text = article.sentences[sentenceIndex];

    // 高亮当前句子
    this._highlightSentence(sentenceIndex);
    this._resetWordHighlights(sentenceIndex);

    // 创建 TTS
    this._state.synth.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'en-US';
    utterance.rate = speed;

    // 词级高亮（近似：按预计时长分配）
    const words = text.split(/\s+/).filter(w => w.length > 0);
    const wordDuration = (text.length / speed) / words.length * 1000;

    this._state.wordIndex = 0;

    utterance.onboundary = e => {
      if (e.name === 'word') {
        this._highlightWord(sentenceIndex, this._state.wordIndex);
        this._state.wordIndex++;
      }
    };

    utterance.onend = () => {
      if (this._state.loopSentence) {
        // 单句循环
        setTimeout(() => this.playCurrentSentence(), 500);
      } else {
        // 自动下一句
        this._state.sentenceIndex++;
        this.playCurrentSentence();
      }
    };

    this._state.utterance = utterance;
    this._state.playing = true;
    this._updatePlayPauseBtn();
    this._state.synth.speak(utterance);
  },

  /** 高亮句子 */
  _highlightSentence(idx) {
    document.querySelectorAll('#listen-subtitle .sentence').forEach(el => {
      el.classList.toggle('active', parseInt(el.dataset.idx) === idx);
    });
  },

  /** 重置词高亮 */
  _resetWordHighlights(sentenceIdx) {
    const sentEl = document.querySelector(`#listen-subtitle .sentence[data-idx="${sentenceIdx}"]`);
    if (!sentEl) return;
    sentEl.querySelectorAll('.word').forEach(w => {
      w.classList.remove('active', 'done');
    });
  },

  /** 高亮当前词 */
  _highlightWord(sentenceIdx, wordIdx) {
    const sentEl = document.querySelector(`#listen-subtitle .sentence[data-idx="${sentenceIdx}"]`);
    if (!sentEl) return;
    const words = sentEl.querySelectorAll('.word');
    words.forEach((w, i) => {
      w.classList.toggle('active', i === wordIdx);
      if (i < wordIdx) w.classList.add('done');
    });
  },

  /** 切换播放/暂停 */
  togglePlayPause() {
    if (this._state.playing) {
      this.pause();
    } else {
      this.resume();
    }
  },

  pause() {
    this._state.synth.pause();
    this._state.playing = false;
    this._updatePlayPauseBtn();
  },

  resume() {
    this._state.synth.resume();
    this._state.playing = true;
    this._updatePlayPauseBtn();
  },

  stop() {
    this._state.synth.cancel();
    this._state.playing = false;
    this._updatePlayPauseBtn();
  },

  _updatePlayPauseBtn() {
    const btn = document.getElementById('listen-playpause');
    btn.textContent = this._state.playing ? '⏸️ 暂停' : '▶️ 播放';
  },

  /** 填充文章选择器 */
  async populateArticles() {
    const articles = await Fetcher.getArticles();
    const sel = document.getElementById('listen-article-select');
    sel.innerHTML = articles.map(a =>
      `<option value="${a.id}">${a.title}</option>`
    ).join('');
  }
};
