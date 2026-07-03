/**
 * db.js - IndexedDB 封装层
 * 提供统一的数据库访问接口
 */
const DB = {
  DB_NAME: 'EnglishTrainer',
  DB_VERSION: 1,

  // 存储名称
  STORES: {
    articles: 'articles',
    vocabulary: 'vocabulary',
    progress: 'progress',    // 学习记录
    settings: 'settings'     // 配置（提醒时间等）
  },

  _db: null,

  /** 打开/创建数据库 */
  async open() {
    if (this._db) return this._db;
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(this.DB_NAME, this.DB_VERSION);
      req.onupgradeneeded = e => {
        const db = e.target.result;
        // 文章存储
        if (!db.objectStoreNames.contains(this.STORES.articles)) {
          const store = db.createObjectStore(this.STORES.articles, { keyPath: 'id' });
          store.createIndex('source', 'source', { unique: false });
          store.createIndex('fetchedAt', 'fetchedAt', { unique: false });
        }
        // 词汇存储
        if (!db.objectStoreNames.contains(this.STORES.vocabulary)) {
          const store = db.createObjectStore(this.STORES.vocabulary, { keyPath: 'word' });
          store.createIndex('nextReview', 'nextReview', { unique: false });
          store.createIndex('level', 'level', { unique: false });
        }
        // 学习进度存储
        if (!db.objectStoreNames.contains(this.STORES.progress)) {
          const store = db.createObjectStore(this.STORES.progress, { keyPath: 'id', autoIncrement: true });
          store.createIndex('date', 'date', { unique: false });
          store.createIndex('type', 'type', { unique: false });
        }
        // 设置存储
        if (!db.objectStoreNames.contains(this.STORES.settings)) {
          db.createObjectStore(this.STORES.settings, { keyPath: 'key' });
        }
      };
      req.onsuccess = e => {
        this._db = e.target.result;
        resolve(this._db);
      };
      req.onerror = e => reject(e.target.error);
    });
  },

  /** 通用：获取全部 */
  async getAll(storeName) {
    const db = await this.open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readonly');
      const req = tx.objectStore(storeName).getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = e => reject(e.target.error);
    });
  },

  /** 通用：通过 key 获取 */
  async get(storeName, key) {
    const db = await this.open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readonly');
      const req = tx.objectStore(storeName).get(key);
      req.onsuccess = () => resolve(req.result);
      req.onerror = e => reject(e.target.error);
    });
  },

  /** 通用：写入 */
  async put(storeName, data) {
    const db = await this.open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      const req = tx.objectStore(storeName).put(data);
      req.onsuccess = () => resolve(req.result);
      req.onerror = e => reject(e.target.error);
    });
  },

  /** 通用：删除 */
  async delete(storeName, key) {
    const db = await this.open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      const req = tx.objectStore(storeName).delete(key);
      req.onsuccess = () => resolve();
      req.onerror = e => reject(e.target.error);
    });
  },

  /** 通用：通过索引查询 */
  async getByIndex(storeName, indexName, value) {
    const db = await this.open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readonly');
      const req = tx.objectStore(storeName).index(indexName).getAll(value);
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = e => reject(e.target.error);
    });
  },

  /** 获取设置项 */
  async getSetting(key, defaultValue = null) {
    const val = await this.get(this.STORES.settings, key);
    return val ? val.value : defaultValue;
  },

  /** 设置设置项 */
  async setSetting(key, value) {
    return this.put(this.STORES.settings, { key, value, updatedAt: Date.now() });
  }
};
