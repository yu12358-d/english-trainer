/**
 * app.js - 应用初始化、路由分发、页面切换
 */
const App = {
  /** 当前页面 */
  currentPage: 'home',

  async init() {
    console.log('🎧 英语听说训练 v1.0 启动');

    // 注册 Service Worker（自动适配子路径）
    this._registerSW();

    // 初始化各模块
    Listen.init();
    Speak.init();
    Reader.init();
    Vocab.init();
    Reminder.init();

    // 页面路由
    this._setupRouting();

    // 全流程初始化
    await this._loadHomePage();     // 获取文章 → 渲染列表 → 填充选择器
    await Reminder.checkIn();       // 自动打卡
    await Vocab.startReview();      // 启动词汇复习

    // 键盘支持
    document.addEventListener('keydown', e => {
      if (this.currentPage === 'read') Reader.handleKey(e);
    });

    console.log('✅ 启动完成');
  },

  /** 注册 Service Worker（自动适配 GitHub Pages 子路径部署） */
  _registerSW() {
    if ('serviceWorker' in navigator) {
      // 根据当前页面路径自动推断 sw.js 位置
      const basePath = document.querySelector('base')?.getAttribute('href')
        || (self.location.pathname.replace(/\/+$/, '') + '/').replace(/\/[^/]+\/$/, '/');
      const swUrl = `${window.location.origin}${basePath}sw.js`.replace(/([^:]\/)\/+/g, '$1');
      navigator.serviceWorker.register(swUrl).catch(e => {
        console.warn('SW registration failed:', e.message);
      });
    }
  },

  /** 暂存首页文章列表（跨页面共享） */
  _articlesCache: [],

  /** 设置路由 */
  _setupRouting() {
    // 底部导航
    document.querySelectorAll('.nav-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        this.navigate(btn.dataset.tab);
      });
    });

    // 返回按钮
    document.querySelectorAll('.btn-back').forEach(btn => {
      btn.addEventListener('click', () => {
        this.navigate(btn.dataset.tab);
      });
    });

    // 快捷入口
    document.querySelectorAll('.qa-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        this.navigate(btn.dataset.tab);
      });
    });
  },

  /** 页面导航 */
  navigate(page) {
    // 切换页面
    document.querySelectorAll('.page').forEach(el => el.classList.remove('active'));
    const target = document.getElementById(`page-${page}`);
    if (target) target.classList.add('active');

    // 底栏高亮
    document.querySelectorAll('.nav-btn').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.tab === page);
    });

    this.currentPage = page;
  },

  /** 加载首页 + 填充选择器 */
  async _loadHomePage() {
    const list = document.getElementById('article-list');
    list.innerHTML = '<div class="loading">正在获取今日文章</div>';

    const articles = await Fetcher.getArticles(true);
    this._articlesCache = articles;

    if (articles.length) {
      this._renderArticleList(articles);
    } else {
      list.innerHTML = '<p style="color:var(--text-muted);text-align:center;padding:20px;">暂无文章，刷新重试或检查网络</p>';
    }

    // 填充各 Tab 的文章选择器（使用缓存数据）
    await this._populateSelectors(articles);

    // 刷新按钮
    document.getElementById('btn-refresh').addEventListener('click', async () => {
      list.innerHTML = '<div class="loading">刷新中</div>';
      const fresh = await Fetcher.getArticles(true);
      this._articlesCache = fresh;
      if (fresh.length) {
        this._renderArticleList(fresh);
        await this._populateSelectors(fresh);
      } else {
        list.innerHTML = '<p style="color:var(--text-muted);text-align:center;padding:20px;">刷新失败，请检查网络</p>';
      }
    });
  },

  /** 渲染文章列表 */
  _renderArticleList(articles) {
    const list = document.getElementById('article-list');
    list.innerHTML = articles.map(a => `
      <div class="article-item" data-id="${a.id}">
        <div class="article-item-title">${a.title}</div>
        <div class="article-item-meta">
          <span class="article-item-source">${a.sourceName || a.source}</span>
          <span>${a.sentences.length} 句</span>
          <span>难度 ${'⭐'.repeat(a.difficulty || 3)}</span>
        </div>
      </div>
    `).join('');

    // 点击 → 直接加载该文章到听模式并跳转
    list.querySelectorAll('.article-item').forEach(el => {
      el.addEventListener('click', () => {
        const id = el.dataset.id;
        // 从缓存中找到完整文章对象
        const article = this._articlesCache.find(a => a.id === id);
        if (article) {
          Listen.loadArticle(article);
          Speak.loadArticle(id);
          Reader.loadArticle(id);
          this.navigate('listen');
        }
      });
    });
  },

  /** 填充所有文章选择器 */
  async _populateSelectors(articles) {
    const list = articles || await Fetcher.getArticles();
    const selListen = document.getElementById('listen-article-select');
    const selSpeak = document.getElementById('speak-article-select');
    const selRead = document.getElementById('read-article-select');

    const opts = list.map(a => `<option value="${a.id}">${a.title}</option>`).join('');
    if (selListen) selListen.innerHTML = opts;
    if (selSpeak) selSpeak.innerHTML = opts;
    if (selRead) selRead.innerHTML = opts;
  }
};

// 页面加载完成后启动
document.addEventListener('DOMContentLoaded', () => App.init());
