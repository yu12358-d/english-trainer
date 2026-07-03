/**
 * speak.js - 说模式：语音识别 + 跟读对比 + 评分
 */
const Speak = {
  _state: {
    article: null,
    currentSentence: '',
    sentenceIndex: 0,
    sentences: [],
    recording: false,
    recognition: null
  },

  init() {
    // 检查浏览器是否支持语音识别
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      document.querySelector('.speak-sentence-area .placeholder').textContent =
        '⚠️ 当前浏览器不支持语音识别。请使用 Chrome Android 或升级 Safari。';
      document.getElementById('speak-record').disabled = true;
      return;
    }

    this._state.recognition = new SpeechRecognition();
    this._state.recognition.lang = 'en-US';
    this._state.recognition.interimResults = false;
    this._state.recognition.continuous = false;

    this._state.recognition.onresult = e => {
      const transcript = e.results[0][0].transcript.toLowerCase().trim();
      this._evaluate(transcript);
    };

    this._state.recognition.onerror = () => {
      document.getElementById('speak-result').innerHTML =
        '<p style="color:var(--accent)">❌ 录音识别失败，请重试</p>';
      this._stopRecordingUI();
    };

    this._state.recognition.onend = () => {
      this._stopRecordingUI();
    };

    // 事件绑定
    document.getElementById('speak-play-ori').addEventListener('click', () => {
      this.playOriginal();
    });

    document.getElementById('speak-record').addEventListener('click', () => {
      this.toggleRecording();
    });

    document.getElementById('speak-article-select').addEventListener('change', e => {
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
    this._state.sentenceIndex = 0;
    this._displaySentence(0);
  },

  /** 显示句子（带可点击选择） */
  _displaySentence(idx) {
    const area = document.getElementById('speak-sentence-area');
    if (!this._state.sentences.length) return;

    this._state.sentenceIndex = Math.max(0, Math.min(idx, this._state.sentences.length - 1));
    this._state.currentSentence = this._state.sentences[this._state.sentenceIndex];

    area.innerHTML = this._state.sentences.map((s, i) =>
      `<span class="sentence${i === this._state.sentenceIndex ? ' active' : ''}" ` +
      `style="cursor:pointer;padding:2px 4px;border-radius:3px;" data-idx="${i}">${s}</span> `
    ).join('');

    // 点击句子切换
    area.querySelectorAll('.sentence').forEach(el => {
      el.addEventListener('click', () => {
        this._displaySentence(parseInt(el.dataset.idx));
        document.getElementById('speak-result').innerHTML = '';
      });
    });

    document.getElementById('speak-result').innerHTML = '';
  },

  /** 播放原声 TTS */
  playOriginal() {
    if (!this._state.currentSentence) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(this._state.currentSentence);
    u.lang = 'en-US';
    u.rate = 0.8;
    window.speechSynthesis.speak(u);
  },

  /** 切换录音 */
  toggleRecording() {
    if (this._state.recording) {
      this._state.recognition.stop();
      this._stopRecordingUI();
    } else {
      this._startRecordingUI();
      this._state.recognition.start();
    }
  },

  _startRecordingUI() {
    this._state.recording = true;
    const btn = document.getElementById('speak-record');
    btn.textContent = '⏹️ 停止';
    btn.classList.add('recording');
    document.getElementById('speak-result').innerHTML = '<p class="loading">录音中</p>';
  },

  _stopRecordingUI() {
    this._state.recording = false;
    const btn = document.getElementById('speak-record');
    btn.textContent = '🎤 录音';
    btn.classList.remove('recording');
  },

  /** 评估发音 */
  _evaluate(transcript) {
    const original = this._state.currentSentence.toLowerCase();
    const origWords = original.split(/\s+/).filter(w => w.length > 0);
    const spokenWords = transcript.split(/\s+/).filter(w => w.length > 0);

    // 逐词对比
    const resultHtml = [];
    let matchCount = 0;
    const totalWords = Math.max(origWords.length, spokenWords.length);

    for (let i = 0; i < Math.max(origWords.length, spokenWords.length); i++) {
      const orig = origWords[i] || '';
      const spoken = spokenWords[i] || '';
      if (!orig && spoken) {
        resultHtml.push(`<span class="match-miss">+${spoken}</span>`);
      } else if (orig && !spoken) {
        resultHtml.push(`<span class="match-bad">${orig}</span>`);
      } else if (orig === spoken) {
        resultHtml.push(`<span class="match-good">${orig}</span>`);
        matchCount++;
      } else if (this._similar(orig, spoken)) {
        resultHtml.push(`<span class="match-good">${spoken}</span>`);
        matchCount++;
      } else {
        resultHtml.push(`<span class="match-bad">${orig}</span>`);
      }
    }

    const score = totalWords > 0 ? Math.round((matchCount / totalWords) * 100) : 0;

    // 记录学习进度
    this._saveProgress(score);

    document.getElementById('speak-result').innerHTML = `
      <div class="score">${score}%</div>
      <div style="margin-bottom:8px;font-size:13px;color:var(--text-muted)">
        你说: ${transcript}
      </div>
      <div>${resultHtml.join(' ')}</div>
      <div style="margin-top:8px;font-size:12px;color:var(--text-muted)">
        <span class="match-good">● 匹配</span>
        <span class="match-bad">● 不匹配</span>
        <span class="match-miss">● 多余</span>
      </div>
    `;
  },

  /** 简单相似度判断 */
  _similar(a, b) {
    if (!a || !b) return false;
    if (a.length < 3 || b.length < 3) return a === b;
    // Levenshtein 距离简单近似
    let diff = 0;
    const len = Math.max(a.length, b.length);
    for (let i = 0; i < Math.min(a.length, b.length); i++) {
      if (a[i] !== b[i]) diff++;
    }
    diff += Math.abs(a.length - b.length);
    return diff / len < 0.3; // 30% 差异以内算匹配
  },

  /** 保存进度 */
  async _saveProgress(score) {
    try {
      await DB.put(DB.STORES.progress, {
        type: 'speak',
        date: new Date().toISOString().split('T')[0],
        sentence: this._state.currentSentence.slice(0, 50),
        score,
        timestamp: Date.now()
      });
    } catch (e) {
      console.warn('Save progress error:', e);
    }
  },

  /** 填充文章选择器 */
  async populateArticles() {
    const articles = await Fetcher.getArticles();
    const sel = document.getElementById('speak-article-select');
    sel.innerHTML = articles.map(a =>
      `<option value="${a.id}">${a.title}</option>`
    ).join('');
  }
};
