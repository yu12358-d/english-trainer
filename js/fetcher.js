/**
 * fetcher.js - RSS 内容获取 + 解析 + 缓存管理
 */
const Fetcher = {
  // RSS 数据源配置
  SOURCES: [
    {
      id: 'voa',
      name: 'VOA Special English',
      url: 'https://learningenglish.voanews.com/api/zpqoertr$',
      parser: 'voa'
    },
    {
      id: 'bbc',
      name: 'BBC 6 Min English',
      url: 'https://feeds.bbci.co.uk/learningenglish/features/6minuteenglish/rss.xml',
      parser: 'bbc'
    }
  ],

  /** 是否正在加载 */
  _loading: false,

  /** 获取所有文章（缓存优先，后台刷新） */
  async getArticles(forceRefresh = false) {
    if (this._loading && !forceRefresh) return [];
    this._loading = true;

    try {
      // 先读缓存
      let articles = await DB.getAll(DB.STORES.articles);
      articles.sort((a, b) => b.fetchedAt - a.fetchedAt);

      // 缓存有效（今天拉过）且非强制刷新 → 直接返回
      const today = new Date().toDateString();
      const cachedToday = articles.some(a =>
        new Date(a.fetchedAt).toDateString() === today
      );
      if (cachedToday && !forceRefresh) {
        this._loading = false;
        return articles;
      }

      // 无缓存或强制刷新 → await 拉取结果
      const fresh = await this._fetchAll();
      if (fresh && fresh.length > 0) {
        articles = fresh;
      }

      this._loading = false;
      return articles;
    } catch (e) {
      console.warn('Fetcher.getArticles error:', e);
      this._loading = false;
      return [];
    }
  },

  /** 后台拉取所有源 */
  async _fetchAll() {
    const results = await Promise.allSettled(
      this.SOURCES.map(src => this._fetchSource(src))
    );
    const articles = results
      .filter(r => r.status === 'fulfilled' && r.value)
      .flatMap(r => r.value);

    // 去重写入
    for (const article of articles) {
      try {
        const existing = await DB.get(DB.STORES.articles, article.id);
        if (!existing) {
          await DB.put(DB.STORES.articles, article);
        }
      } catch (e) {
        console.warn('Save article error:', article.id, e);
      }
    }
    return articles;
  },

  /** CORS 代理列表（依次尝试） */
  CORS_PROXIES: [
    null,  // 直接请求优先
    'https://api.allorigins.win/raw?url=',
    'https://corsproxy.io/?'
  ],

  /** 抓取单个 RSS 源（带 CORS 代理 fallback） */
  async _fetchSource(source) {
    for (const proxy of this.CORS_PROXIES) {
      try {
        const url = proxy ? `${proxy}${encodeURIComponent(source.url)}` : source.url;
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 10000);
        const resp = await fetch(url, { signal: ctrl.signal });
        clearTimeout(timer);
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        const xml = await resp.text();
        if (!xml || xml.length < 50) throw new Error('Empty response');
        return this._parseRSS(xml, source);
      } catch (e) {
        console.warn(`Fetch ${source.id} via ${proxy || 'direct'} failed:`, e.message);
        continue; // 尝试下一个代理
      }
    }
    console.warn(`All fetch attempts failed for ${source.id}, using fallback content`);
    return this._getFallbackArticles(source);
  },

  /** 内置备用文章（RSS 全部失败时使用） */
  _getFallbackArticles(source) {
    const demos = [
      {
        title: 'The Benefits of Learning a New Language',
        body: `Learning a new language can change your life in many ways. Studies show that bilingual people have better problem-solving skills. They can also focus more easily on important tasks. Language learning helps you understand different cultures. It opens doors to new friendships and career opportunities. The best time to start learning a language is now. Even practicing for ten minutes every day can make a big difference.`,
        link: ''
      },
      {
        title: 'How Technology is Changing Education',
        body: `Technology is changing the way we learn. In the past, students had to go to a classroom to study. Today, they can learn from anywhere in the world. Online courses and educational apps make knowledge accessible to everyone. Artificial intelligence can create personalized learning plans for each student. Virtual reality allows students to explore historical places without leaving their homes. The future of education is exciting and full of possibilities.`,
        link: ''
      },
      {
        title: 'Simple Ways to Improve Your English Every Day',
        body: `Improving your English does not have to be difficult. You can start by reading one short article every day. Listening to English podcasts during your commute is another great habit. Try to think in English instead of translating from your native language. Speaking with yourself in front of a mirror can help your pronunciation. Writing a daily journal in English will improve your grammar. The key is to be consistent and patient with yourself.`,
        link: ''
      }
    ];

    return demos.map((d, i) => {
      const sentences = this._splitSentences(d.body);
      return {
        id: `${source.id}-demo-${i}`,
        source: source.id,
        sourceName: source.name,
        title: d.title,
        body: d.body,
        sentences,
        link: d.link,
        pubDate: Date.now() - (i * 86400000),
        fetchedAt: Date.now(),
        difficulty: this._estimateDifficulty(d.body),
        vocabulary: this._extractVocabulary(d.body)
      };
    });
  },

  /** 解析 RSS XML */
  _parseRSS(xml, source) {
    const parser = new DOMParser();
    const doc = parser.parseFromString(xml, 'text/xml');
    const items = doc.querySelectorAll('item');
    const articles = [];

    for (const item of items) {
      const title = this._getNodeText(item, 'title');
      const description = this._getNodeText(item, 'description');
      const link = this._getNodeText(item, 'link');
      const pubDate = this._getNodeText(item, 'pubDate') || this._getNodeText(item, 'dc\\:date');

      // 提取纯文本
      const body = this._stripHtml(description || title);
      if (!body) continue;

      const sentences = this._splitSentences(body);

      const id = `${source.id}-${this._hashCode(link || title)}`;

      articles.push({
        id,
        source: source.id,
        sourceName: source.name,
        title: this._stripHtml(title),
        body,
        sentences,
        link,
        pubDate: pubDate ? new Date(pubDate).getTime() : Date.now(),
        fetchedAt: Date.now(),
        difficulty: this._estimateDifficulty(body),
        vocabulary: this._extractVocabulary(body)
      });
    }

    return articles;
  },

  /** 提取 XML 节点文本 */
  _getNodeText(parent, selector) {
    const el = parent.querySelector(selector);
    return el ? el.textContent.trim() : '';
  },

  /** 去除 HTML 标签 */
  _stripHtml(text) {
    return text
      .replace(/<[^>]+>/g, ' ')
      .replace(/&[a-z]+;/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  },

  /** 分句 */
  _splitSentences(text) {
    // 按 . ! ? 分句，保留缩写（如 Dr. Mr. U.S.）
    const raw = text.match(/[^.!?]*[.!?]+/g) || [text];
    return raw
      .map(s => s.trim())
      .filter(s => s.length > 10); // 过滤太短的残句
  },

  /** 估算难度（基于平均词长） */
  _estimateDifficulty(text) {
    const words = text.split(/\s+/).filter(w => w.length > 0);
    if (words.length === 0) return 3;
    const avgLen = words.reduce((s, w) => s + w.length, 0) / words.length;
    if (avgLen < 4.5) return 2;
    if (avgLen < 5.5) return 3;
    if (avgLen < 6.5) return 4;
    return 5;
  },

  /** 提取可能生词（长度 6-15，不包含常见词） */
  _extractVocabulary(text) {
    const commonWords = new Set([
      'the','be','to','of','and','a','in','that','have','i','it','for','not','on',
      'with','he','as','you','do','at','this','but','his','by','from','they','we',
      'her','she','or','an','will','my','one','all','would','there','their','what',
      'so','up','out','if','about','who','get','which','go','me','when','make',
      'can','like','time','no','just','him','know','take','people','into','year',
      'your','good','some','could','them','see','other','than','then','now','look',
      'only','come','its','over','think','also','back','after','use','two','how',
      'our','work','first','well','way','even','new','want','because','any','these',
      'give','day','most','us','has','been','more','said','very','every','still',
      'many','here','thing','world','long','too','much','own','should','may','great'
    ]);

    const words = text.toLowerCase().match(/\b[a-z]{6,15}\b/g) || [];
    const unique = [...new Set(words)];
    return unique.filter(w => !commonWords.has(w)).slice(0, 20);
  },

  /** 简单哈希 */
  _hashCode(str) {
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
      const chr = str.charCodeAt(i);
      hash = ((hash << 5) - hash) + chr;
      hash |= 0;
    }
    return Math.abs(hash).toString(36);
  }
};
