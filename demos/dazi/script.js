    /***********************
     * 1. 用户选择状态
     ***********************/
    const audioState = {
      context: null,
      master: null,
      musicGain: null,
      musicTimer: null,
      enabled: true,
      step: 0
    };

    function initAudio() {
      if (audioState.context) {
        if (audioState.context.state === "suspended") audioState.context.resume();
        return;
      }
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return;
      const context = new AudioContext();
      const master = context.createGain();
      const musicGain = context.createGain();
      master.gain.value = 0.48;
      musicGain.gain.value = 0.075;
      musicGain.connect(master);
      master.connect(context.destination);
      audioState.context = context;
      audioState.master = master;
      audioState.musicGain = musicGain;
      startAmbientMusic();
    }

    function playTone(frequency, duration = 0.08, type = "sine", volume = 0.12, delay = 0) {
      const context = audioState.context;
      if (!context || !audioState.enabled) return;
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      const start = context.currentTime + delay;
      oscillator.type = type;
      oscillator.frequency.setValueAtTime(frequency, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(volume, start + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
      oscillator.connect(gain);
      gain.connect(audioState.master);
      oscillator.start(start);
      oscillator.stop(start + duration + 0.02);
    }

    function playSound(name) {
      initAudio();
      if (!audioState.context || !audioState.enabled) return;
      if (name === "tap") {
        playTone(520, 0.055, "sine", 0.055);
      } else if (name === "select") {
        playTone(660, 0.08, "sine", 0.07);
        playTone(880, 0.11, "sine", 0.055, 0.045);
      } else if (name === "add") {
        playTone(440, 0.08, "triangle", 0.06);
        playTone(660, 0.12, "sine", 0.06, 0.055);
      } else if (name === "remove") {
        playTone(520, 0.08, "sine", 0.05);
        playTone(360, 0.11, "triangle", 0.045, 0.04);
      } else if (name === "page") {
        playTone(392, 0.09, "sine", 0.045);
        playTone(587, 0.13, "sine", 0.04, 0.055);
      } else if (name === "result") {
        [523, 659, 784, 1047].forEach((note, index) => {
          playTone(note, 0.32, "sine", 0.055, index * 0.09);
        });
      } else if (name === "warning") {
        playTone(220, 0.12, "triangle", 0.055);
      }
    }

    function playAmbientNote() {
      const context = audioState.context;
      if (!context || !audioState.enabled) return;
      const progression = [
        [261.63, 329.63, 392],
        [220, 261.63, 329.63],
        [174.61, 220, 261.63],
        [196, 246.94, 293.66]
      ];
      const chord = progression[audioState.step % progression.length];
      chord.forEach((frequency, index) => {
        const oscillator = context.createOscillator();
        const gain = context.createGain();
        const now = context.currentTime;
        oscillator.type = index === 0 ? "sine" : "triangle";
        oscillator.frequency.value = frequency;
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.exponentialRampToValueAtTime(index === 0 ? 0.045 : 0.018, now + 0.18);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 2.7);
        oscillator.connect(gain);
        gain.connect(audioState.musicGain);
        oscillator.start(now);
        oscillator.stop(now + 2.8);
      });
      audioState.step += 1;
    }

    function startAmbientMusic() {
      if (audioState.musicTimer) return;
      playAmbientNote();
      audioState.musicTimer = setInterval(playAmbientNote, 2400);
    }

    function toggleMusic() {
      initAudio();
      audioState.enabled = !audioState.enabled;
      const button = document.getElementById("soundToggle");
      button.classList.toggle("muted", !audioState.enabled);
      button.setAttribute("aria-label", audioState.enabled ? "关闭背景音乐" : "开启背景音乐");
      if (audioState.enabled) {
        audioState.context.resume();
        playSound("select");
        playAmbientNote();
      }
    }

    const appState = {
      state: "",
      scene: "",
      buddy: "",
      style: "",
      selectedProducts: [],
      activeCategory: "上装",
      timer: 15,
      timerId: null
    };

    /***********************
     * 2. 选择题数据
     ***********************/
    const STATE_OPTIONS = [
      { text: "想出片", icon: "📸" },
      { text: "想松弛", icon: "☁️" },
      { text: "想社交", icon: "🎤" },
      { text: "想搞点新鲜感", icon: "🧃" },
      { text: "想低调但好看", icon: "🧢" },
      { text: "想被夸一句“你今天好会搭”", icon: "✨" }
    ];

    const SCENE_OPTIONS = [
      { text: "校园上课局", icon: "🎒" },
      { text: "宿舍楼下拿快递局", icon: "📦" },
      { text: "周末逛街局", icon: "🛍️" },
      { text: "音乐节出片局", icon: "🎧" },
      { text: "社团见面局", icon: "🤝" },
      { text: "职场新人通勤局", icon: "🚇" },
      { text: "约会见面局", icon: "💗" },
      { text: "旅行拍照局", icon: "🧳" }
    ];

    const BUDDY_OPTIONS = [
      { text: "拍照搭子", icon: "📷" },
      { text: "逛街搭子", icon: "🛒" },
      { text: "饭搭子", icon: "🍜" },
      { text: "摸鱼搭子", icon: "🐟" },
      { text: "显眼包搭子", icon: "🌟" },
      { text: "松弛感搭子", icon: "🛋️" },
      { text: "细节控搭子", icon: "🔍" },
      { text: "氛围感搭子", icon: "🌙" }
    ];

    const STYLE_OPTIONS = [
      { text: "中性休闲", icon: "👟" },
      { text: "运动街头", icon: "🏀" },
      { text: "清爽通勤", icon: "🧳" },
      { text: "甜酷出片", icon: "🕶️" },
      { text: "简约基础", icon: "⚪" },
      { text: "可爱元气", icon: "🍓" },
      { text: "工装机能", icon: "🧷" },
      { text: "韩系干净感", icon: "🫧" }
    ];

    /***********************
     * 3. 商品池：Codex 后续重点改这里
     ***********************/
    const PRODUCTS = [
      // 上装
      { name: "宽松卫衣", category: "上装", tags: ["中性", "松弛", "校园"] },
      { name: "字母 T 恤", category: "上装", tags: ["中性", "基础", "街头"] },
      { name: "撞色短袖", category: "上装", tags: ["出片", "街头", "显眼"] },
      { name: "条纹衬衫", category: "上装", tags: ["通勤", "韩系", "清爽"] },
      { name: "牛仔外套", category: "上装", tags: ["街头", "基础", "出游"] },
      { name: "防晒外套", category: "上装", tags: ["旅行", "实用", "清爽"] },
      { name: "针织开衫", category: "上装", tags: ["氛围", "约会", "韩系"] },
      { name: "工装马甲", category: "上装", tags: ["工装", "机能", "中性"] },
      { name: "POLO 衫", category: "上装", tags: ["通勤", "清爽", "基础"] },
      { name: "棒球夹克", category: "上装", tags: ["街头", "运动", "中性"] },

      // 下装
      { name: "直筒牛仔裤", category: "下装", tags: ["中性", "基础", "百搭"] },
      { name: "工装裤", category: "下装", tags: ["工装", "街头", "机能"] },
      { name: "休闲短裤", category: "下装", tags: ["运动", "松弛", "出游"] },
      { name: "阔腿裤", category: "下装", tags: ["中性", "韩系", "舒适"] },
      { name: "运动长裤", category: "下装", tags: ["运动", "校园", "街头"] },
      { name: "百褶裙", category: "下装", tags: ["元气", "校园", "出片"] },
      { name: "牛仔半裙", category: "下装", tags: ["甜酷", "出片", "逛街"] },
      { name: "伞裙", category: "下装", tags: ["氛围", "约会", "精致"] },
      { name: "西装裤", category: "下装", tags: ["通勤", "清爽", "基础"] },
      { name: "休闲五分裤", category: "下装", tags: ["中性", "松弛", "出游"] },

      // 鞋包
      { name: "帆布包", category: "鞋包", tags: ["校园", "基础", "中性"] },
      { name: "托特包", category: "鞋包", tags: ["通勤", "实用", "清爽"] },
      { name: "斜挎包", category: "鞋包", tags: ["逛街", "中性", "出片"] },
      { name: "双肩包", category: "鞋包", tags: ["旅行", "校园", "实用"] },
      { name: "小方包", category: "鞋包", tags: ["精致", "约会", "出片"] },
      { name: "腰包", category: "鞋包", tags: ["机能", "街头", "出游"] },
      { name: "棒球包", category: "鞋包", tags: ["运动", "街头", "显眼"] },
      { name: "厚底鞋", category: "鞋包", tags: ["甜酷", "出片", "显高"] },
      { name: "运动鞋", category: "鞋包", tags: ["中性", "运动", "舒适"] },
      { name: "休闲拖鞋", category: "鞋包", tags: ["松弛", "宿舍", "日常"] },

      // 配饰
      { name: "棒球帽", category: "配饰", tags: ["街头", "中性", "运动"] },
      { name: "渔夫帽", category: "配饰", tags: ["旅行", "松弛", "出片"] },
      { name: "墨镜", category: "配饰", tags: ["出片", "显眼", "旅行"] },
      { name: "银色项链", category: "配饰", tags: ["中性", "细节", "街头"] },
      { name: "手链", category: "配饰", tags: ["细节", "精致", "约会"] },
      { name: "发夹", category: "配饰", tags: ["元气", "精致", "出片"] },
      { name: "耳饰", category: "配饰", tags: ["精致", "氛围", "约会"] },
      { name: "腰带", category: "配饰", tags: ["机能", "细节", "通勤"] },
      { name: "彩色袜子", category: "配饰", tags: ["显眼", "街头", "有梗"] },
      { name: "手机挂绳", category: "配饰", tags: ["实用", "潮趣", "出游"] },

      // 个护/美妆
      { name: "防晒霜", category: "个护", tags: ["旅行", "通勤", "实用"] },
      { name: "清爽洁面", category: "个护", tags: ["基础", "清爽", "日常"] },
      { name: "控油散粉", category: "个护", tags: ["通勤", "出片", "清爽"] },
      { name: "护唇膏", category: "个护", tags: ["基础", "约会", "日常"] },
      { name: "香氛喷雾", category: "个护", tags: ["约会", "氛围", "精致"] },
      { name: "自然眉笔", category: "个护", tags: ["清爽", "通勤", "精致"] },
      { name: "元气腮红", category: "个护", tags: ["元气", "出片", "甜酷"] },
      { name: "亮色唇釉", category: "个护", tags: ["显眼", "约会", "出片"] },
      { name: "定型喷雾", category: "个护", tags: ["街头", "出片", "实用"] },
      { name: "便携湿巾", category: "个护", tags: ["旅行", "实用", "日常"] },

      // 潮玩
      { name: "玩偶挂件", category: "潮玩", tags: ["潮趣", "出片", "元气"] },
      { name: "趣味钥匙扣", category: "潮玩", tags: ["有梗", "日常", "细节"] },
      { name: "拍照贴纸", category: "潮玩", tags: ["出片", "社交", "有梗"] },
      { name: "卡套", category: "潮玩", tags: ["校园", "实用", "潮趣"] },
      { name: "小夜灯", category: "潮玩", tags: ["宿舍", "氛围", "生活"] },
      { name: "耳机收纳包", category: "潮玩", tags: ["实用", "通勤", "潮趣"] },
      { name: "手机支架", category: "潮玩", tags: ["宿舍", "实用", "摸鱼"] },
      { name: "盲盒摆件", category: "潮玩", tags: ["潮趣", "社交", "有梗"] },
      { name: "搪胶公仔", category: "潮玩", tags: ["潮趣", "出片", "收藏"] },
      { name: "旅行收纳袋", category: "潮玩", tags: ["旅行", "实用", "出游"] }
    ];

    const CATEGORIES = ["上装", "下装", "鞋包", "配饰", "个护", "潮玩"];

    /***********************
     * 4. 结果库：Codex 后续重点改这里
     ***********************/
    const RESULT_DATA = {
      "周末出片主理人": {
        copy: [
          "你不是随便出门，你是在给生活布景。",
          "今天的你适合用亮色和配饰制造记忆点。",
          "三福帮你把普通逛街变成一场街拍局。"
        ],
        keywords: ["出片感", "亮色", "层次", "氛围感"],
        recs: {
          "A. 中性基础版": "服装：字母 T 恤 + 直筒牛仔裤；鞋包：斜挎包 / 运动鞋；配饰：墨镜 / 银色项链；个护：防晒霜 / 香氛喷雾；潮玩：玩偶挂件。",
          "B. 亮眼出片版": "服装：撞色短袖 + 工装裤；鞋包：棒球包；配饰：彩色袜子 / 棒球帽；个护：定型喷雾 / 护唇膏；潮玩：拍照贴纸。",
          "C. 精致细节版": "服装：针织开衫 + 牛仔半裙 / 直筒裤；鞋包：小方包；配饰：发夹 / 耳饰 / 手链；个护：元气腮红 / 护唇膏；潮玩：趣味钥匙扣。"
        }
      },
      "校园松弛感玩家": {
        copy: [
          "你今天不想用力，但依然想好看。",
          "舒服、干净、耐看，就是你的校园搭案。",
          "三福帮你把日常上课穿出松弛感。"
        ],
        keywords: ["舒适", "干净", "耐看", "不费力"],
        recs: {
          "A. 中性基础版": "服装：宽松卫衣 + 直筒牛仔裤；鞋包：帆布包；配饰：棒球帽；个护：清爽洁面 / 护唇膏；潮玩：卡套。",
          "B. 运动休闲版": "服装：棒球夹克 + 运动长裤；鞋包：运动鞋 / 双肩包；配饰：彩色袜子；个护：防晒霜；潮玩：耳机收纳包。",
          "C. 元气细节版": "服装：针织开衫 + 百褶裙 / 阔腿裤；鞋包：小方包；配饰：发夹 / 手链；个护：元气腮红；潮玩：趣味钥匙扣。"
        }
      },
      "社交显眼包": {
        copy: [
          "你不是来参加活动的，你是来制造记忆点的。",
          "有梗、有色彩、有存在感，就是你的主场。",
          "三福帮你一秒成为人群里的话题点。"
        ],
        keywords: ["高存在感", "撞色", "有梗", "破冰"],
        recs: {
          "A. 街头中性版": "服装：撞色短袖 + 工装裤；鞋包：腰包 / 厚底鞋；配饰：银色项链 / 墨镜；个护：定型喷雾；潮玩：盲盒摆件。",
          "B. 亮眼出片版": "服装：棒球夹克 + 休闲短裤；鞋包：棒球包；配饰：彩色袜子 / 棒球帽；个护：亮色唇釉 / 护唇膏；潮玩：拍照贴纸。",
          "C. 潮趣细节版": "服装：工装马甲 + 直筒牛仔裤；鞋包：斜挎包；配饰：手机挂绳 / 腰带；个护：香氛喷雾；潮玩：搪胶公仔。"
        }
      },
      "职场新人轻通勤": {
        copy: [
          "你想看起来靠谱，但不想变得无聊。",
          "清爽、得体、有细节，是你的通勤答案。",
          "三福帮你把新人感穿成轻熟感。"
        ],
        keywords: ["清爽", "得体", "细节", "通勤"],
        recs: {
          "A. 中性通勤版": "服装：条纹衬衫 + 西装裤；鞋包：托特包；配饰：腰带 / 银色项链；个护：自然眉笔 / 控油散粉；潮玩：耳机收纳包。",
          "B. 简约基础版": "服装：POLO 衫 + 直筒牛仔裤；鞋包：斜挎包 / 运动鞋；配饰：手链；个护：清爽洁面；潮玩：卡套。",
          "C. 精致细节版": "服装：针织开衫 + 西装裤 / 伞裙；鞋包：小方包；配饰：耳饰 / 手链；个护：香氛喷雾；潮玩：简约挂件。"
        }
      },
      "约会氛围感选手": {
        copy: [
          "你今天不只是在见面，也是在制造心动氛围。",
          "柔和色彩和精致细节，是你的加分项。",
          "三福帮你把普通约会变成浪漫片段。"
        ],
        keywords: ["柔和", "精致", "亲近感", "氛围"],
        recs: {
          "A. 清爽约会版": "服装：条纹衬衫 + 直筒牛仔裤；鞋包：斜挎包；配饰：手链 / 银色项链；个护：护唇膏 / 香氛喷雾；潮玩：趣味钥匙扣。",
          "B. 氛围出片版": "服装：针织开衫 + 伞裙 / 阔腿裤；鞋包：小方包；配饰：耳饰 / 发夹；个护：元气腮红 / 水润唇妆；潮玩：爱心挂件。",
          "C. 甜酷细节版": "服装：牛仔外套 + 牛仔半裙 / 工装裤；鞋包：厚底鞋；配饰：墨镜 / 银色项链；个护：亮色唇釉；潮玩：玩偶挂件。"
        }
      },
      "旅行乱逛探险家": {
        copy: [
          "你的路线不一定明确，但状态一定在线。",
          "耐走、好装、上镜，是你的旅行搭案。",
          "三福帮你把随便逛逛变成城市漫游。"
        ],
        keywords: ["耐走", "随性", "上镜", "实用"],
        recs: {
          "A. 中性机能版": "服装：防晒外套 + 工装裤；鞋包：双肩包 / 运动鞋；配饰：墨镜 / 渔夫帽；个护：防晒霜 / 便携湿巾；潮玩：旅行收纳袋。",
          "B. 街头漫游版": "服装：字母 T 恤 + 休闲五分裤；鞋包：腰包；配饰：棒球帽 / 手机挂绳；个护：定型喷雾；潮玩：拍照贴纸。",
          "C. 出片旅行版": "服装：牛仔外套 + 阔腿裤 / 伞裙；鞋包：斜挎包；配饰：墨镜 / 手链；个护：香氛喷雾；潮玩：搪胶公仔。"
        }
      }
    };

    /***********************
     * 5. 初始化页面
     ***********************/
    renderOptionGroup("stateOptions", STATE_OPTIONS, "state", "stateNext");
    renderOptionGroup("sceneOptions", SCENE_OPTIONS, "scene", "sceneNext");
    renderOptionGroup("buddyOptions", BUDDY_OPTIONS, "buddy", "buddyNext");
    renderOptionGroup("styleOptions", STYLE_OPTIONS, "style", "styleNext");
    renderTabs();
    renderProducts();

    function renderOptionGroup(containerId, list, key, nextBtnId) {
      const container = document.getElementById(containerId);
      container.innerHTML = list.map(item => `
        <button class="option-card" data-value="${item.text}" onclick="selectOption('${containerId}', '${key}', '${item.text}', '${nextBtnId}')">
          <span class="emoji">${item.icon}</span>
          ${item.text}
        </button>
      `).join("");
    }

    function selectOption(containerId, key, value, nextBtnId) {
      playSound("select");
      appState[key] = value;
      document.querySelectorAll(`#${containerId} .option-card`).forEach(card => {
        card.classList.toggle("selected", card.dataset.value === value);
      });
      document.getElementById(nextBtnId).disabled = false;
      showToast("已选择：" + value);
    }

    function goScreen(name) {
      document.querySelectorAll(".screen").forEach(screen => screen.classList.remove("active"));
      document.getElementById("screen-" + name).classList.add("active");
    }

    /***********************
     * 6. 商品小游戏
     ***********************/
    function renderTabs() {
      const tabs = document.getElementById("categoryTabs");
      tabs.innerHTML = CATEGORIES.map(cat => `
        <button class="tab ${cat === appState.activeCategory ? "active" : ""}" onclick="setCategory('${cat}')">${cat}</button>
      `).join("");
    }

    function setCategory(cat) {
      playSound("tap");
      appState.activeCategory = cat;
      renderTabs();
      renderProducts();
    }

    function renderProducts() {
      const grid = document.getElementById("productGrid");
      const list = PRODUCTS.filter(item => item.category === appState.activeCategory);
      grid.innerHTML = list.map(item => {
        const isSelected = appState.selectedProducts.some(p => p.name === item.name);
        return `
          <button class="product-card ${isSelected ? "selected" : ""}" onclick="toggleProduct('${item.name}')">
            <span class="sanfu-tag">SANFU PICK</span>
            <div class="product-name">${item.name}</div>
            <div class="product-meta">${item.category}</div>
            <div class="tag-list">
              ${item.tags.map(tag => `<span class="tag">${tag}</span>`).join("")}
            </div>
          </button>
        `;
      }).join("");
    }

    function toggleProduct(name) {
      const item = PRODUCTS.find(p => p.name === name);
      const exists = appState.selectedProducts.some(p => p.name === name);

      if (exists) {
        playSound("remove");
        appState.selectedProducts = appState.selectedProducts.filter(p => p.name !== name);
      } else {
        if (appState.selectedProducts.length >= 5) {
          playSound("warning");
          showToast("最多选择 5 个商品");
          return;
        }
        playSound("add");
        appState.selectedProducts.push(item);
        showToast(item.name + " 已加入搭案篮子");
      }

      renderProducts();
      renderBasket();
    }

    function renderBasket() {
      document.getElementById("basketCount").textContent = `${appState.selectedProducts.length} / 5`;
      const basket = document.getElementById("basketItems");

      if (appState.selectedProducts.length === 0) {
        basket.innerHTML = `<span class="basket-chip">点击商品加入篮子</span>`;
        return;
      }

      basket.innerHTML = appState.selectedProducts.map(item => `
        <button class="basket-chip" onclick="toggleProduct('${item.name}')">${item.name} ×</button>
      `).join("");
    }

    function startGame() {
      goScreen("game");
      appState.timer = 15;
      renderBasket();
      renderProducts();
      clearInterval(appState.timerId);

      document.getElementById("timerText").textContent = "15s";
      document.getElementById("timerFill").style.width = "100%";

      appState.timerId = setInterval(() => {
        appState.timer -= 1;
        document.getElementById("timerText").textContent = appState.timer + "s";
        document.getElementById("timerFill").style.width = `${(appState.timer / 15) * 100}%`;

        if (appState.timer <= 0) {
          clearInterval(appState.timerId);
          showResult();
        }
      }, 1000);
    }

    /***********************
     * 7. 结果生成逻辑：Codex 可重点优化
     ***********************/
    function getResultName() {
      const text = [
        appState.state,
        appState.scene,
        appState.buddy,
        appState.style,
        ...appState.selectedProducts.flatMap(p => p.tags),
        ...appState.selectedProducts.map(p => p.name)
      ].join(" ");

      if (/通勤|职场|POLO|衬衫|西装裤|托特包|清爽/.test(text)) {
        return "职场新人轻通勤";
      }

      if (/旅行|防晒|双肩包|渔夫帽|工装机能|工装裤|机能|出游/.test(text)) {
        return "旅行乱逛探险家";
      }

      if (/约会|氛围|香氛|针织|小方包|伞裙|精致/.test(text)) {
        return "约会氛围感选手";
      }

      if (/社交|显眼|音乐节|撞色|彩色|街头|盲盒|拍照贴纸/.test(text)) {
        return "社交显眼包";
      }

      if (/校园|松弛|宿舍|卫衣|帆布包|基础|中性休闲/.test(text)) {
        return "校园松弛感玩家";
      }

      return "周末出片主理人";
    }

    function buildChibiLook(resultName) {
      const selected = category =>
        appState.selectedProducts.find(product => product.category === category);
      const top = selected("上装");
      const bottom = selected("下装");
      const bag = selected("鞋包");
      const accessory = selected("配饰");
      const beauty = selected("个护");
      const toy = selected("潮玩");
      const allText = [
        resultName,
        appState.style,
        ...appState.selectedProducts.map(product => product.name),
        ...appState.selectedProducts.flatMap(product => product.tags)
      ].join(" ");

      const palettes = {
        "周末出片主理人": ["#ff6f9f", "#6ebde8", "#fff0a6", "#e34379"],
        "校园松弛感玩家": ["#86c6a8", "#f4e6c9", "#7fa8d8", "#557d69"],
        "社交显眼包": ["#ff735d", "#38a8e0", "#f7d53b", "#d93678"],
        "职场新人轻通勤": ["#8fa4bc", "#e9d9ce", "#465c76", "#d48888"],
        "约会氛围感选手": ["#ef9fba", "#f5d8e1", "#a995c7", "#d65c8b"],
        "旅行乱逛探险家": ["#78ad8c", "#e6b35e", "#5c83a7", "#486d5a"]
      };
      const palette = palettes[resultName] || palettes["周末出片主理人"];

      const topType = /卫衣/.test(top?.name || "") ? "hoodie"
        : /外套|夹克|马甲|开衫/.test(top?.name || "") ? "jacket"
        : /衬衫|POLO/.test(top?.name || "") ? "shirt"
        : "tee";
      const bottomType = /裙/.test(bottom?.name || "") ? "skirt"
        : /短裤|五分裤/.test(bottom?.name || "") ? "shorts"
        : "pants";
      const hasHat = /帽/.test(accessory?.name || "");
      const hasGlasses = /墨镜/.test(accessory?.name || "");
      const hasHairClip = /发夹|发饰/.test(accessory?.name || "");
      const hasBag = Boolean(bag && /包/.test(bag.name));
      const bagType = /双肩/.test(bag?.name || "") ? "backpack"
        : /斜挎|小方|腰包/.test(bag?.name || "") ? "crossbody"
        : "tote";
      const hasBlush = /腮红|唇|香氛/.test(beauty?.name || "");
      const cuteHair = /可爱|甜酷|约会|氛围|韩系/.test(allText);
      const toyIcon = /玩偶|公仔/.test(toy?.name || "") ? "✦"
        : /钥匙|挂件/.test(toy?.name || "") ? "♥"
        : /贴纸|卡套/.test(toy?.name || "") ? "★"
        : "●";

      return `
        <div class="chibi-stage" style="--look-top:${palette[0]};--look-bottom:${palette[1]};--look-accent:${palette[2]};--look-deep:${palette[3]};">
          <div class="chibi-label">
            <span>SANFU OOTD AVATAR</span>
            <strong>你的 Q 版搭案已换装</strong>
          </div>
          <div class="chibi-spark spark-a">✦</div>
          <div class="chibi-spark spark-b">✧</div>
          <div class="chibi-character ${topType} ${bottomType} ${bagType} ${cuteHair ? "cute-hair" : ""}">
            <div class="chibi-shadow"></div>
            ${hasHat ? '<div class="chibi-hat"><i></i></div>' : ""}
            <div class="chibi-hair hair-back"></div>
            <div class="chibi-head">
              <div class="chibi-hair hair-front"></div>
              ${hasHairClip ? '<i class="hair-clip">✦</i>' : ""}
              ${hasGlasses ? '<div class="chibi-glasses"><i></i><i></i></div>' : ""}
              <i class="eye eye-left"></i><i class="eye eye-right"></i>
              <i class="cheek cheek-left ${hasBlush ? "strong" : ""}"></i>
              <i class="cheek cheek-right ${hasBlush ? "strong" : ""}"></i>
              <i class="chibi-mouth"></i>
            </div>
            <div class="chibi-neck"></div>
            <div class="chibi-body">
              <div class="chibi-top"><i class="top-detail"></i><b>S</b></div>
              <i class="chibi-arm arm-left"></i><i class="chibi-arm arm-right"></i>
              ${hasBag ? '<div class="chibi-bag"><i></i></div>' : ""}
              <div class="chibi-bottom"></div>
              <i class="chibi-leg leg-left"></i><i class="chibi-leg leg-right"></i>
              <i class="chibi-shoe shoe-left"></i><i class="chibi-shoe shoe-right"></i>
              ${toy ? `<div class="chibi-toy">${toyIcon}</div>` : ""}
            </div>
          </div>
          <div class="chibi-outfit-note">
            <span>${top?.name || "三福灵感上装"}</span>
            <i>+</i>
            <span>${bottom?.name || "三福百搭下装"}</span>
          </div>
        </div>
      `;
    }

    function showResult() {
      clearInterval(appState.timerId);
      playSound("result");

      const name = getResultName();
      const data = RESULT_DATA[name];

      const selectedText = appState.selectedProducts.length
        ? appState.selectedProducts.map(p => p.name).join(" / ")
        : "你空手开局，但三福已经帮你补齐搭案灵感";

      document.getElementById("resultPoster").innerHTML = `
        <div class="result-brandline">
          <span class="result-sanfu">SANFU</span>
          <span>三福生活新「搭」案</span>
          <span class="result-no">NO.${String(Date.now()).slice(-6)}</span>
        </div>
        <div class="brand-pill">三福潮趣人格鉴定</div>
        <h2 class="result-name">${name}</h2>
        ${buildChibiLook(name)}

        <div class="result-copy">
          ${data.copy.map(line => `<p>${line}</p>`).join("")}
        </div>

        <div class="keyword-row">
          ${data.keywords.map(key => `<span class="keyword">#${key}</span>`).join("")}
        </div>

        <div class="sanfu-receipt">
          <div class="receipt-title"><span>本局档案</span><small>YOUR SANFU FILE</small></div>
          <p><strong>今日状态：</strong>${appState.state}</p>
          <p><strong>生活场景：</strong>${appState.scene}</p>
          <p><strong>搭子类型：</strong>${appState.buddy}</p>
          <p><strong>风格偏好：</strong>${appState.style}</p>
          <p><strong>已选商品：</strong>${selectedText}</p>
        </div>

        <div class="recommend-heading">
          <span>三福全品类搭案</span>
          <small>服装 · 鞋包 · 配饰 · 个护 · 潮玩</small>
        </div>
        ${Object.entries(data.recs).map(([title, content]) => `
          <div class="recommend">
            <h3>${title}</h3>
            <p>${content}</p>
          </div>
        `).join("")}
        <div class="result-footer">
          <div class="sanfu-colorcode" aria-label="三福品牌色">
            <i></i><i></i><i></i><i></i><i></i>
          </div>
          <strong>和潮趣，一起主个局</strong>
          <span>年轻人的潮流生活市集</span>
        </div>
      `;

      goScreen("result");
    }

    function openActionSheet(id) {
      const sheet = document.getElementById(id);
      sheet.classList.add("open");
      sheet.setAttribute("aria-hidden", "false");
      document.body.classList.add("sheet-open");
      setTimeout(() => sheet.querySelector(".sheet-close")?.focus(), 80);
    }

    function closeActionSheet(id) {
      const sheet = document.getElementById(id);
      sheet.classList.remove("open");
      sheet.setAttribute("aria-hidden", "true");
      if (!document.querySelector(".action-sheet.open")) {
        document.body.classList.remove("sheet-open");
      }
    }

    function openSaveSettings() {
      openActionSheet("saveSheet");
    }

    function getInviteDetails() {
      const resultName = document.querySelector(".result-name")?.textContent || "生活新搭案";
      const codeSeed = [appState.scene, appState.buddy, resultName].join("");
      let hash = 0;
      for (const character of codeSeed) hash = ((hash << 5) - hash + character.charCodeAt(0)) | 0;
      const code = `搭子${String(Math.abs(hash) % 10000).padStart(4, "0")}`;
      const scene = appState.scene || "今日生活局";
      const buddy = appState.buddy || "好搭子";
      const url = `${location.href.split("#")[0]}#invite-${encodeURIComponent(code)}`;
      return {
        resultName,
        code,
        url,
        title: `三福搭子召集令｜${scene}`,
        text: `我刚测出「${resultName}」搭案，正在召集一位${buddy}！来三福和我一起主个局，组局暗号：${code}`
      };
    }

    function openInvitePanel() {
      const invite = getInviteDetails();
      document.getElementById("inviteTitle").textContent = `${appState.buddy || "好搭子"}，就等你了`;
      document.getElementById("inviteMessage").textContent = `我在「${appState.scene || "今日生活局"}」测出了 ${invite.resultName}，一起把这场局搭起来吧。`;
      document.getElementById("inviteCode").textContent = invite.code;
      document.getElementById("inviteMeta").textContent = `${appState.style || "今日风格"} · ${appState.selectedProducts.length} 件搭案单品`;
      document.getElementById("shareSupportTip").textContent = navigator.share
        ? "点击后可选择微信、短信等系统分享方式。"
        : "当前浏览器不支持系统分享，将自动复制邀请文案。";
      openActionSheet("inviteSheet");
    }

    async function writeClipboard(text) {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        return;
      }
      const textarea = document.createElement("textarea");
      textarea.value = text;
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand("copy");
      textarea.remove();
    }

    async function copyInviteText() {
      const invite = getInviteDetails();
      try {
        await writeClipboard(`${invite.text}\n${invite.url}`);
        showToast("邀请文案和链接已复制");
      } catch (error) {
        showToast("复制失败，请长按文案复制");
      }
    }

    async function shareInvite() {
      const invite = getInviteDetails();
      if (navigator.share) {
        try {
          await navigator.share({ title: invite.title, text: invite.text, url: invite.url });
          showToast("邀请已发出，等搭子上线");
          return;
        } catch (error) {
          if (error.name === "AbortError") return;
        }
      }
      await copyInviteText();
    }

    function inlinePosterStyles(clone) {
      const sourceNodes = [document.getElementById("resultPoster"), ...document.getElementById("resultPoster").querySelectorAll("*")];
      const cloneNodes = [clone, ...clone.querySelectorAll("*")];
      sourceNodes.forEach((node, index) => {
        const computed = getComputedStyle(node);
        const cssText = Array.from(computed).map(property => `${property}:${computed.getPropertyValue(property)};`).join("");
        cloneNodes[index].setAttribute("style", cssText);
      });
    }

    function createPosterSvg(options) {
      const poster = document.getElementById("resultPoster");
      const clone = poster.cloneNode(true);
      inlinePosterStyles(clone);
      clone.style.width = `${poster.offsetWidth}px`;
      clone.style.height = "auto";
      clone.style.boxSizing = "border-box";

      if (options.watermark) {
        const watermark = document.createElement("div");
        watermark.textContent = "SANFU 三福生活新搭案 · 和潮趣，一起主个局";
        watermark.style.cssText = "margin-top:16px;padding:12px 14px;border-radius:14px;background:#f45b98;color:#fff;text-align:center;font:800 12px/1.4 Arial,sans-serif;letter-spacing:.5px;";
        clone.appendChild(watermark);
      }

      const width = poster.offsetWidth;
      const naturalHeight = poster.scrollHeight + (options.watermark ? 58 : 0);
      const height = options.ratio === "story" ? Math.round(width * 4 / 3) : naturalHeight;
      const wrapper = document.createElement("div");
      wrapper.setAttribute("xmlns", "http://www.w3.org/1999/xhtml");
      wrapper.style.cssText = `width:${width}px;height:${height}px;overflow:hidden;background:#fff2f3;padding:0;box-sizing:border-box;`;
      wrapper.appendChild(clone);
      const markup = new XMLSerializer().serializeToString(wrapper);
      return {
        width,
        height,
        svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><foreignObject width="100%" height="100%">${markup}</foreignObject></svg>`
      };
    }

    async function downloadResultPoster() {
      const button = document.getElementById("downloadPosterBtn");
      const ratio = document.querySelector('input[name="saveRatio"]:checked').value;
      const scale = Number(document.querySelector('input[name="saveScale"]:checked').value);
      const watermark = document.getElementById("saveWatermark").checked;
      const originalText = button.textContent;
      button.disabled = true;
      button.textContent = "正在生成图片…";

      try {
        const poster = createPosterSvg({ ratio, watermark });
        const svgBlob = new Blob([poster.svg], { type: "image/svg+xml;charset=utf-8" });
        const imageUrl = URL.createObjectURL(svgBlob);
        const image = new Image();
        await new Promise((resolve, reject) => {
          image.onload = resolve;
          image.onerror = reject;
          image.src = imageUrl;
        });

        const canvas = document.createElement("canvas");
        canvas.width = poster.width * scale;
        canvas.height = poster.height * scale;
        const context = canvas.getContext("2d");
        context.scale(scale, scale);
        context.fillStyle = "#fff2f3";
        context.fillRect(0, 0, poster.width, poster.height);
        context.drawImage(image, 0, 0, poster.width, poster.height);
        URL.revokeObjectURL(imageUrl);

        const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/png", 1));
        if (!blob) throw new Error("PNG generation failed");
        const downloadUrl = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = downloadUrl;
        link.download = `三福生活新搭案-${Date.now()}.png`;
        link.click();
        setTimeout(() => URL.revokeObjectURL(downloadUrl), 1200);
        closeActionSheet("saveSheet");
        showToast("高清搭案图片已保存");
      } catch (error) {
        console.error(error);
        showToast("图片生成失败，请稍后重试");
      } finally {
        button.disabled = false;
        button.textContent = originalText;
      }
    }

    /***********************
     * 8. 工具函数
     ***********************/
    function showToast(text) {
      const toast = document.getElementById("toast");
      toast.textContent = text;
      toast.classList.add("show");

      clearTimeout(showToast.timer);
      showToast.timer = setTimeout(() => {
        toast.classList.remove("show");
      }, 1700);
    }

    function restart() {
      clearInterval(appState.timerId);

      appState.state = "";
      appState.scene = "";
      appState.buddy = "";
      appState.style = "";
      appState.selectedProducts = [];
      appState.activeCategory = "上装";
      appState.timer = 15;

      document.querySelectorAll(".option-card").forEach(card => card.classList.remove("selected"));
      ["stateNext", "sceneNext", "buddyNext", "styleNext"].forEach(id => {
        document.getElementById(id).disabled = true;
      });

      renderTabs();
      renderProducts();
      renderBasket();
      goScreen("home");
    }

    const mediaAudio = {
      enabled: false,
      started: false,
      bgm: new Audio("assets/audio/bgm-cat-walk.mp3"),
      clips: {
        tap: "assets/audio/ui-click.mp3",
        select: "assets/audio/ui-select.mp3",
        add: "assets/audio/ui-select.mp3",
        remove: "assets/audio/ui-click.mp3",
        page: "assets/audio/ui-select.mp3",
        result: "assets/audio/success.mp3",
        warning: "assets/audio/ui-click.mp3"
      }
    };

    mediaAudio.bgm.loop = true;
    mediaAudio.bgm.volume = 0.18;
    mediaAudio.bgm.preload = "auto";
    mediaAudio.bgm.autoplay = true;

    function syncSoundButton() {
      const button = document.getElementById("soundToggle");
      if (!button) return;
      button.classList.toggle("muted", !mediaAudio.enabled);
      button.setAttribute("aria-label", mediaAudio.enabled ? "关闭背景音乐" : "开启背景音乐");
    }

    initAudio = function() {
      if (!mediaAudio.enabled) return;
      if (!mediaAudio.bgm.paused) {
        mediaAudio.started = true;
        return;
      }
      mediaAudio.bgm.play().then(() => {
        mediaAudio.started = true;
        syncSoundButton();
      }).catch(() => {
        mediaAudio.started = false;
      });
    };

    playSound = function(name) {
      initAudio();
      if (!mediaAudio.enabled) return;
      const clip = new Audio(mediaAudio.clips[name] || mediaAudio.clips.tap);
      clip.volume = name === "result" ? 0.62 : 0.4;
      clip.play().catch(() => {});
    };

    toggleMusic = function() {
      mediaAudio.enabled = !mediaAudio.enabled;
      if (mediaAudio.enabled) {
        initAudio();
        const clip = new Audio(mediaAudio.clips.select);
        clip.volume = 0.4;
        clip.play().catch(() => {});
      } else {
        mediaAudio.bgm.pause();
        mediaAudio.started = false;
      }
      syncSoundButton();
    };

    toggleProduct = function(name) {
      const item = PRODUCTS.find(product => product.name === name);
      const exists = appState.selectedProducts.some(product => product.name === name);

      if (exists) {
        playSound("remove");
        appState.selectedProducts = appState.selectedProducts.filter(product => product.name !== name);
      } else {
        const sameCategory = appState.selectedProducts.find(product => product.category === item.category);
        appState.selectedProducts = appState.selectedProducts.filter(product => product.category !== item.category);
        appState.selectedProducts.push(item);
        playSound("add");
        showToast(sameCategory
          ? `${item.category}已替换为：${item.name}`
          : `${item.name} 已加入搭案篮子`);
      }

      renderProducts();
      renderBasket();

      if (!exists) {
        const nextCategory = CATEGORIES.find(category =>
          !appState.selectedProducts.some(product => product.category === category)
        );
        if (nextCategory) setTimeout(() => setCategory(nextCategory), 260);
      }
    };

    renderBasket = function() {
      document.getElementById("basketCount").textContent =
        `${appState.selectedProducts.length} / ${CATEGORIES.length}`;
      const basket = document.getElementById("basketItems");

      basket.innerHTML = CATEGORIES.map(category => {
        const item = appState.selectedProducts.find(product => product.category === category);
        return item
          ? `<button class="basket-chip selected-chip" onclick="toggleProduct('${item.name}')"><small>${category}</small>${item.name} ×</button>`
          : `<button class="basket-chip empty-chip" onclick="setCategory('${category}')"><small>${category}</small>待选择</button>`;
      }).join("");
    };

    startGame = function() {
      goScreen("game");
      appState.timer = 30;
      renderBasket();
      renderProducts();
      clearInterval(appState.timerId);

      document.getElementById("timerText").textContent = "30s";
      document.getElementById("timerFill").style.width = "100%";

      appState.timerId = setInterval(() => {
        appState.timer -= 1;
        document.getElementById("timerText").textContent = appState.timer + "s";
        document.getElementById("timerFill").style.width = `${(appState.timer / 30) * 100}%`;

        if (appState.timer <= 0) {
          clearInterval(appState.timerId);
          showResult();
        }
      }, 1000);
    };

    appState.timer = 30;

    // Default to music on. If audible autoplay is blocked, the first touch starts it.
    syncSoundButton();
    initAudio();

    const unlockDefaultMusic = () => {
      if (mediaAudio.enabled && mediaAudio.bgm.paused) initAudio();
    };
    document.addEventListener("pointerdown", unlockDefaultMusic, { once: true });
    document.addEventListener("touchstart", unlockDefaultMusic, { once: true, passive: true });

    document.addEventListener("click", event => {
      const button = event.target.closest(".btn");
      if (!button || button.disabled) return;
      initAudio();
      playSound("tap");
    });

    document.addEventListener("keydown", event => {
      if (event.key !== "Escape") return;
      const openSheet = document.querySelector(".action-sheet.open");
      if (openSheet) closeActionSheet(openSheet.id);
    });
  
