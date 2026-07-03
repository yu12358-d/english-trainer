/**
 * app.js - 应用初始化、路由分发、页面切换
 */
const App = {
  /** 当前页面 */
  currentPage: 'home',

  async init() {
    console.log('🎧 英语听说训练 v1.0 启动');

    // 注册 Service Worker
    this._registerSW();

    // 初始化各模块
    Listen.init();
    Speak.init();
    Reader.init();
    Vocab.init();
    Reminder.init();

    // 页面路由
    this._setupRouting();

    // 加载文章列表
    await this._loadHomePage();

    // 填充各 Tab 的文章选择器
    await this._populateSelectors();

    // 自动打卡
    await Reminder.checkIn();

    // 启动词汇复习
    await Vocab.startReview();

    // 键盘支持
    document.addEventListener('keydown', e => {
      if (this.currentPage === 'read') Reader.handleKey(e);
    });

    console.log('✅ 启动完成');
  },

  /** 注册 Service Worker */
  _registerSW() {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(e => {
        console.warn('SW registration failed:', e);
      });
    }
  },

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

  /** 加载首页 */
  async _loadHomePage() {
    const list = document.getElementById('article-list');
    list.innerHTML = '<div class="loading">正在获取今日文章</div>';

    const articles = await Fetcher.getArticles(true); // 首次加载强制拉取

    if (articles.length) {
      this._renderArticleList(articles);
      await this._populateSelectors();
    } else {
      list.innerHTML = '<p style="color:var(--text-muted);text-align:center;padding:20px;">暂无文章，刷新重试或检查网络</p>';
    }

    // 刷新按钮
    document.getElementById('btn-refresh').addEventListener('click', async () => {
      list.innerHTML = '<div class="loading">刷新中</div>';
      const fresh = await Fetcher.getArticles(true);
      if (fresh.length) {
        this._renderArticleList(fresh);
        await this._populateSelectors();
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

    // 点击跳转到听模式
    list.querySelectorAll('.article-item').forEach(el => {
      el.addEventListener('click', () => {
        const id = el.dataset.id;
        // 先加载到各 Tab
        const listenSel = document.getElementById('listen-article-select');
        listenSel.value = id;
        Listen.loadArticle(id);
        this.navigate('listen');
      });
    });
  },

  /** 填充所有文章选择器 */
  async _populateSelectors() {
    await Listen.populateArticles();
    await Speak.populateArticles();
    await Reader.populateArticles();
  }
};

// 页面加载完成后启动
document.addEventListener('DOMContentLoaded', () => App.init());
