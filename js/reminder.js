/**
 * reminder.js - 提醒调度系统
 * 每日固定提醒 + SRS 复习提醒 + 打卡记录
 */
const Reminder = {
  CHECK_INTERVAL: 60000, // 每分钟检查一次
  _timer: null,
  _notifiedToday: new Set(),

  init() {
    this._setupUI();
    this._startChecker();
    this._loadStreak().then(streak => {
      document.getElementById('streak-display').textContent = `🔥 ${streak} 天`;
    });
  },

  /** 设置提醒 UI */
  _setupUI() {
    const card = document.getElementById('reminder-card');
    // 通知权限请求
    const notifSupported = 'Notification' in window;
    if (notifSupported && Notification.permission === 'default') {
      const promptDiv = document.createElement('div');
      promptDiv.className = 'notif-prompt show';
      promptDiv.innerHTML = `
        <span>🔔 允许通知可获得学习提醒</span>
        <button id="notif-allow-btn">允许</button>
      `;
      card.parentNode.insertBefore(promptDiv, card);
      document.getElementById('notif-allow-btn').addEventListener('click', () => {
        Notification.requestPermission();
        promptDiv.classList.remove('show');
      });
    }
  },

  /** 启动定时检查 */
  _startChecker() {
    this._checkTasks();
    this._timer = setInterval(() => this._checkTasks(), this.CHECK_INTERVAL);
  },

  /** 检查任务 */
  async _checkTasks() {
    const now = new Date();
    const today = now.toISOString().split('T')[0];
    const tasks = [];

    // 1. 今日学习提醒
    const remindTime = await DB.getSetting('remindTime', '20:00');
    const currentMin = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

    if (currentMin === remindTime && !this._notifiedToday.has(`daily-${today}`)) {
      this._notifiedToday.add(`daily-${today}`);
      const articles = await Fetcher.getArticles();
      const dueCount = await Vocab.getDueCount();
      const msg = `📚 今日有 ${articles.length} 篇文章，${dueCount} 个生词待复习`;
      tasks.push(msg);
      this._pushNotification('🎯 该练英语了', msg);
    }

    // 2. 生词复习提醒
    const dueWords = await Vocab.getDueWords();
    if (dueWords.length > 0) {
      tasks.push(`📝 ${dueWords.length} 个生词需要复习`);
      // 每天只提醒一次
      if (!this._notifiedToday.has(`vocab-${today}`) && dueWords.length >= 3) {
        this._notifiedToday.add(`vocab-${today}`);
        this._pushNotification('📝 词汇复习提醒', `你有 ${dueWords.length} 个生词需要复习`);
      }
    }

    // 3. 今日已完成
    const todayProgress = await DB.getByIndex(DB.STORES.progress, 'date', today);
    const listenDone = todayProgress.some(p => p.type === 'listen');
    const speakDone = todayProgress.some(p => p.type === 'speak');
    const vocabDone = todayProgress.some(p => p.type === 'vocab-review');

    if (listenDone || speakDone || vocabDone) {
      const doneList = [];
      if (listenDone) doneList.push('👂 听');
      if (speakDone) doneList.push('🗣️ 说');
      if (vocabDone) doneList.push('📝 词汇');
      tasks.push(`✅ 今日已完成: ${doneList.join(' ')}`);
    } else {
      tasks.push('💪 今天还没开始学习，加油！');
    }

    // 更新 UI
    const container = document.getElementById('reminder-tasks');
    container.innerHTML = tasks.map(t => `<div class="reminder-task">${t}</div>`).join('');
  },

  /** 推送浏览器通知 */
  _pushNotification(title, body) {
    if (!('Notification' in window)) return;
    if (Notification.permission === 'granted') {
      try {
        new Notification(title, { body, icon: '/icons/icon-192.png' });
      } catch (e) {
        console.warn('Notification error:', e);
      }
    }
  },

  /** 打卡记录 */
  async checkIn() {
    const today = new Date().toISOString().split('T')[0];
    const records = await DB.getByIndex(DB.STORES.progress, 'type', 'checkin');
    if (records.some(r => r.date === today)) return; // 已打卡

    await DB.put(DB.STORES.progress, {
      type: 'checkin',
      date: today,
      timestamp: Date.now()
    });

    const streak = await this._loadStreak();
    document.getElementById('streak-display').textContent = `🔥 ${streak} 天`;
    return streak;
  },

  /** 计算连续天数 */
  async _loadStreak() {
    const records = await DB.getByIndex(DB.STORES.progress, 'type', 'checkin');
    const dates = records.map(r => r.date).sort().reverse();

    if (dates.length === 0) return 0;

    let streak = 1;
    const today = new Date().toISOString().split('T')[0];
    if (dates[0] !== today && dates[0] !== this._yesterday()) {
      return 0; // 今天和昨天都没打卡则中断
    }

    for (let i = 1; i < dates.length; i++) {
      const prev = new Date(dates[i - 1]);
      const curr = new Date(dates[i]);
      const diff = (prev.getTime() - curr.getTime()) / (1000 * 60 * 60 * 24);
      if (Math.round(diff) === 1) {
        streak++;
      } else {
        break;
      }
    }
    return streak;
  },

  _yesterday() {
    const d = new Date();
    d.setDate(d.getDate() - 1);
    return d.toISOString().split('T')[0];
  },

  /** 获取今日学习统计（供首页显示） */
  async getTodayStats() {
    const today = new Date().toISOString().split('T')[0];
    const records = await DB.getByIndex(DB.STORES.progress, 'date', today);
    return {
      total: records.length,
      speakScores: records.filter(r => r.type === 'speak').map(r => r.score),
      vocabCorrect: records.filter(r => r.type === 'vocab-review' && r.correct).length,
      vocabTotal: records.filter(r => r.type === 'vocab-review').length
    };
  }
};
