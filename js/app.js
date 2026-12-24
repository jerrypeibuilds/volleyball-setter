/**
 * app.js
 * 主应用逻辑（Web版）
 * 处理页面切换、动画控制、用户交互
 */

// ========== 全局状态 ==========
let currentPage = 'index'; // 当前页面：index, tutorial, setter
let gameState = {
  currentRotation: 1,              // 当前轮次 (1-6)
  rotationOffset: 0,               // 轮次偏移 (用户设置二传起始位置时改变)
  setterPosition: 2,               // 二传位置 (1-6)
  players: [],                     // 所有球员数据
  isAnimating: false,              // 是否正在播放动画
  isOriginalPosition: true,        // 是否显示原始站位
  attackZone: 4,                   // 接应的预定进攻号位（决定发球前采用哪套接发站位）
  attackOptionsOpen: false,
  highlightKey: null,
  highlightRole: '',
  customNames: {}                  // 用户自定义球员名字 (key: player-base-X)
};

// ========== 自定义名字持久化（localStorage，刷新不丢） ==========
const CUSTOM_NAMES_KEY = 'vbsetter_custom_names';

function loadCustomNames() {
  try {
    const raw = localStorage.getItem(CUSTOM_NAMES_KEY);
    if (raw) gameState.customNames = JSON.parse(raw) || {};
  } catch (e) { /* 忽略读取失败 */ }
}

function saveCustomNames() {
  try {
    localStorage.setItem(CUSTOM_NAMES_KEY, JSON.stringify(gameState.customNames));
  } catch (e) { /* 忽略写入失败 */ }
}

// ========== 页面初始化 ==========
document.addEventListener('DOMContentLoaded', function() {
  loadCustomNames();
  // 读取 hash，支持切换语言后停留在同一页面
  let initial = (location.hash || '').replace('#', '');
  if (!['index', 'tutorial', 'setter'].includes(initial)) {
    initial = 'index';
  }
  showPage(initial);
  if (initial === 'setter' && new URLSearchParams(location.search).get('formation') === 'opposite-right') {
    setAttackZone(2);
    togglePosition();
  }
});

// ========== 语言切换 ==========
/**
 * 切换到中文版（/zh/），并保留当前页面
 */
function switchLang() {
  location.href = 'zh/index.html#' + currentPage;
}

// ========== 页面切换函数 ==========

/**
 * 显示指定页面
 */
function showPage(pageName) {
  // 隐藏所有页面
  document.querySelectorAll('.page').forEach(page => {
    page.classList.remove('active');
  });
  
  // 显示目标页面
  const targetPage = document.getElementById(pageName + '-page');
  if (targetPage) {
    targetPage.classList.add('active');
    currentPage = pageName;
    
    // 如果是setter页面，初始化游戏
    if (pageName === 'setter') {
      initSetterPage();
    }
  }
}

/**
 * 跳转到二传插上主页面
 */
function goToSetter() {
  showPage('setter');
}

/**
 * 跳转到规则说明页
 */
function goToTutorial() {
  showPage('tutorial');
}

/**
 * 返回首页
 */
function goBack() {
  showPage('index');
}

// ========== 二传插上页面逻辑 ==========

/**
 * 初始化二传插上页面
 */
function initSetterPage() {
  gameState.attackOptionsOpen = false;
  console.log('初始化二传插上页面');
  
  // 重置状态 (但不重置 rotationOffset，保留用户的选择)
  gameState.currentRotation = 1;
  gameState.isAnimating = false;
  gameState.isOriginalPosition = true; // 初始显示原始站位
  
  // 初始化轮转状态
  initRotation();
  
  // 绘制球员
  renderPlayers();
  
  // 更新UI
  updateUI();
  
  // 更新按钮文字
  const toggleBtn = document.getElementById('toggle-position-btn');
  if (toggleBtn) {
    toggleBtn.textContent = 'Move ➜';
  }
}

/**
 * 获取逻辑轮次 (考虑偏移量)
 * 用户看到的 "第1轮" 可能对应逻辑上的 "第X轮"
 */
function getEffectiveRotation(displayRotation) {
  // 逻辑：(显示轮次 - 1 + 偏移量) % 6 + 1
  return ((displayRotation - 1 + gameState.rotationOffset) % 6) + 1;
}

/**
 * 初始化轮转状态
 */
function initRotation() {
  const rotation = gameState.currentRotation;
  // 使用 effectiveRotation 获取实际的逻辑数据
  const effectiveRotation = getEffectiveRotation(rotation);
  gameState.setterPosition = getSetterPosition(effectiveRotation);
  gameState.players = getAllPlayersPositions(effectiveRotation);
}

/**
 * 渲染球员到球场
 * (修改版：复用DOM元素以支持CSS动画)
 */
function renderPlayers() {
  const container = document.getElementById('players-container');
  if (!container) return;
  
  // 检查是否是首次渲染（容器为空）
  const isFirstRender = container.children.length === 0;
  
  gameState.players.forEach(player => {
    // 根据当前状态决定使用哪个坐标
    let coords;
    if (gameState.isOriginalPosition) {
      // 原始站位：使用标准位置坐标
      coords = getPositionCoords(player.position);
    } else if (gameState.setterPosition === 1 && gameState.attackZone === 2) {
      coords = OPPOSITE_RIGHT_FORMATION[player.id] || player.coords;
    } else {
      // 实际接发球站位：使用计算后的坐标（含插上等）
      coords = player.coords;
    }
    
    // 尝试查找现有球员元素 (使用新的唯一 ID)
    let playerDiv = document.getElementById(player.id);
    
    // 如果元素不存在（页面首次加载），则创建
    let isNewElement = false;
    if (!playerDiv) {
      playerDiv = document.createElement('button');
      playerDiv.type = 'button';
      playerDiv.id = player.id; // 使用唯一 ID
      container.appendChild(playerDiv);
      isNewElement = true;
    }

    // 如果是首次渲染或新元素，暂时禁用 transition 以避免从 (0,0) 飞过来的动画
    if (isFirstRender || isNewElement) {
      playerDiv.style.transition = 'none';
      playerDiv.style.left = coords.x + '%';
      playerDiv.style.top = coords.y + '%';
      
      // 强制重绘 (Reflow) 让 transition: none 生效
      void playerDiv.offsetWidth;
      
      // 恢复 transition (稍微延迟一点，或者在下一帧恢复，这里简单设为空字符串让CSS接管)
      // 使用 setTimeout 确保下一帧才恢复动画
      setTimeout(() => {
        playerDiv.style.transition = '';
      }, 50);
    } else {
      // 正常移动，使用 CSS transition
      playerDiv.style.transition = ''; // 确保使用 CSS 定义的 transition
      playerDiv.style.left = coords.x + '%';
      playerDiv.style.top = coords.y + '%';
    }
    
    const key = player.nameKey || player.id;
    const label = gameState.customNames[key] || player.name;
    const selected = gameState.highlightKey === key;
    playerDiv.className = 'player ' + (selected ? 'player-highlighted' : 'player-other');
    playerDiv.setAttribute('aria-pressed', String(selected));
    playerDiv.setAttribute('aria-label', label);
    playerDiv.dataset.key = key;
    const text = document.createElement('span');
    text.className = 'player-role';
    text.textContent = label;
    const units = Array.from(label).reduce((n, c) => n + (/[^\x00-\x7f]/.test(c) ? 1 : 0.69), 0);
    text.style.fontSize = Math.min(1.5, 4.45 / Math.max(1, units)) + 'em';
    playerDiv.replaceChildren(text);
    playerDiv.onclick = () => {
      gameState.highlightKey = gameState.highlightKey === key ? null : key;
      gameState.highlightRole = gameState.highlightKey ? player.name : '';
      renderPlayers();
    };
  });
  renderPlayerTools();
}

function renderPlayerTools() {
  const selection = gameState.highlightKey;
  const hint = document.getElementById('player-hint');
  const details = document.getElementById('selection-details');
  const editor = document.getElementById('rename-form');
  editor.hidden = true;
  hint.hidden = !!selection;
  details.hidden = !selection;
  if (!selection) return;

  const current = gameState.players.find(p => p.nameKey === selection);
  const label = gameState.customNames[selection] || gameState.highlightRole;
  const cap = document.getElementById('selection-name');
  cap.textContent = label;
  const offCourt = document.getElementById('off-court');
  offCourt.hidden = !!current;
  document.getElementById('clear-highlight').onclick = () => {
    gameState.highlightKey = null;
    gameState.highlightRole = '';
    renderPlayers();
  };
  const rename = document.getElementById('rename-player');
  const input = document.getElementById('name-input');
  function cancelEdit() {
    editor.hidden = true;
    details.hidden = false;
    rename.focus({preventScroll:true});
  }
  rename.onclick = () => {
    details.hidden = true;
    editor.hidden = false;
    input.value = label;
    input.placeholder = gameState.highlightRole;
    input.focus({preventScroll:true});
    input.select();
  };
  editor.onsubmit = event => {
    event.preventDefault();
    if (selection !== gameState.highlightKey) return;
    const newName = input.value.trim().slice(0,5);
    if (newName && newName !== gameState.highlightRole) gameState.customNames[selection] = newName;
    else delete gameState.customNames[selection];
    saveCustomNames();
    renderPlayers();
    rename.focus({preventScroll:true});
  };
  document.getElementById('cancel-name').onclick = cancelEdit;
  input.onkeydown = event => {
    if (event.key === 'Escape' && !event.isComposing) cancelEdit();
  };
}

/**
 * 更新UI显示
 */
function updateUI() {
  // 更新轮次显示
  const rotationDisplay = document.getElementById('rotation-display');
  if (rotationDisplay) {
    rotationDisplay.textContent = `Round ${gameState.currentRotation}`;
    
    // ⚡️ 交互逻辑：如果是第1轮，允许点击设置起始位置
    if (gameState.currentRotation === 1 && !gameState.isAnimating) {
      rotationDisplay.disabled = false;
      rotationDisplay.onclick = function() {
        showStartPosModal();
      };
      rotationDisplay.title = "Click to set setter's starting position";
    } else {
      rotationDisplay.disabled = true;
      rotationDisplay.onclick = null;
      rotationDisplay.title = "";
    }
  }
  
  const attackControl = document.getElementById('attack-control');
  attackControl.hidden = !gameState.isOriginalPosition || gameState.setterPosition !== 1;
  const expanded = gameState.attackOptionsOpen;
  const serveIndicator = document.getElementById('serve-indicator');
  serveIndicator.setAttribute('aria-expanded', String(expanded));
  serveIndicator.textContent = gameState.attackZone === 2 ? 'Opposite to 2' : 'Opposite stays 4';
  const options = document.getElementById('attack-options');
  options.hidden = !expanded;
  options.querySelectorAll('button').forEach(button => {
    button.setAttribute('aria-pressed', String(Number(button.dataset.zone) === gameState.attackZone));
  });
  const phaseLabel = document.getElementById('actual-pos-label');
  phaseLabel.textContent = phaseLabel.dataset.receive;
  phaseLabel.style.display = gameState.isOriginalPosition ? 'none' : 'inline';

  // 更新按钮状态
  updateButtonStates();
}

/**
 * 更新按钮状态
 */
function updateButtonStates() {
  const prevBtn = document.getElementById('prev-btn');
  const nextBtn = document.getElementById('next-btn');
  const nextBtnText = document.getElementById('next-btn-text');
  
  if (prevBtn) {
    if (gameState.currentRotation === 1 || gameState.isAnimating) {
      prevBtn.classList.add('btn-disabled');
    } else {
      prevBtn.classList.remove('btn-disabled');
    }
  }
  
  if (nextBtn) {
    if (gameState.isAnimating) {
      nextBtn.classList.add('btn-disabled');
      if (nextBtnText) nextBtnText.textContent = 'Loading...';
    } else {
      nextBtn.classList.remove('btn-disabled');
      if (nextBtnText) {
        nextBtnText.textContent = gameState.currentRotation === 6 ? 'Restart' : 'Next ▶';
      }
    }
  }
}

// ========== 轮转控制函数 ==========

/**
 * 下一轮
 */
function nextRotation() {
  if (gameState.isAnimating) {
    return;
  }
  
  gameState.isAnimating = true;
  updateButtonStates();
  
  let nextRot;
  if (gameState.currentRotation === 6) {
    nextRot = 1;
  } else {
    nextRot = gameState.currentRotation + 1;
  }
  
  playRotationAnimation(nextRot);
}

/**
 * 上一轮
 */
function prevRotation() {
  if (gameState.isAnimating || gameState.currentRotation === 1) {
    return;
  }
  
  gameState.isAnimating = true;
  updateButtonStates();
  
  const prevRot = gameState.currentRotation - 1;
  playRotationAnimation(prevRot);
}

/**
 * 播放轮转动画（实际不再播放动画，直接跳转）
 */
function playRotationAnimation(nextRot) {
  gameState.attackOptionsOpen = false;
  // 重置为原始站位模式
  gameState.isOriginalPosition = true;
  
  // 更新按钮文字
  const toggleBtn = document.getElementById('toggle-position-btn');
  if (toggleBtn) {
    toggleBtn.textContent = 'Move ➜';
  }

  // 确保变回原始样式
  const courtContainer = document.querySelector('.court-container');
  if (courtContainer) {
    courtContainer.classList.remove('variation');
  }
  
  // 更新轮次
  gameState.currentRotation = nextRot;
  
  initRotation();
  renderPlayers();
  gameState.isAnimating = false;
  updateUI();
}

// ========== 开关控制函数 ==========

/**
 * 切换原始站位/实际接发球站位
 */
function togglePosition() {
  gameState.attackOptionsOpen = false;
  // 切换状态
  gameState.isOriginalPosition = !gameState.isOriginalPosition;
  
  console.log('切换站位模式：', gameState.isOriginalPosition ? '原始站位' : '实际接发球站位');
  
  // 更新按钮文字
  const toggleBtn = document.getElementById('toggle-position-btn');
  if (toggleBtn) {
    toggleBtn.textContent = gameState.isOriginalPosition ? 'Move ➜' : 'Reset ↺';
  }
  
  // 切换场地容器的 CSS 类（控制三米线和背景数字变化）
  const courtContainer = document.querySelector('.court-container');
  if (courtContainer) {
    if (gameState.isOriginalPosition) {
      courtContainer.classList.remove('variation');
    } else {
      courtContainer.classList.add('variation');
    }
  }
  
  // 重新渲染球员和UI
  renderPlayers();
  updateUI();
}

/**
 * 更新场地背景数字的位置
 */
function updateCourtLabels() {
  for (let i = 1; i <= 6; i++) {
    const label = document.getElementById(`court-label-${i}`);
    if (label) {
      // 默认使用 POSITION_COORDS (原始位置)
      let coords = POSITION_COORDS[i];
      
      // 如果是“变化”模式，且配置了 COURT_ACTUAL_POSITIONS，则使用新坐标
      if (!gameState.isOriginalPosition && typeof COURT_ACTUAL_POSITIONS !== 'undefined' && COURT_ACTUAL_POSITIONS[i]) {
        coords = COURT_ACTUAL_POSITIONS[i];
      }
      
      label.style.left = coords.x + '%';
      label.style.top = coords.y + '%';
    }
  }
}

function toggleAttackOptions() {
  gameState.attackOptionsOpen = !gameState.attackOptionsOpen;
  updateUI();
}

function setAttackZone(zone) {
  gameState.attackZone = zone;
  gameState.attackOptionsOpen = false;
  updateUI();
}

// ========== 开轮设置模态框控制 ==========

let currentWheelPos = 1; // 当前滚轮选中的位置

function showStartPosModal() {
  const modal = document.getElementById('start-pos-modal');
  if (modal) {
    modal.classList.add('show');
    document.getElementById('rotation-display').setAttribute('aria-expanded', 'true');
    
    // 初始化滚轮位置
    initWheelPosition();
  }
}

function closeStartPosModal() {
  const modal = document.getElementById('start-pos-modal');
  if (modal) {
    modal.classList.remove('show');
    document.getElementById('rotation-display').setAttribute('aria-expanded', 'false');
  }
}

// 初始化滚轮：滚动到当前 offset 对应的位置
function initWheelPosition() {
  const SETTER_POSITIONS_REF = [1, 6, 5, 4, 3, 2];
  const currentStartPos = SETTER_POSITIONS_REF[gameState.rotationOffset];
  
  const wheel = document.getElementById('pos-wheel');
  if (!wheel) return;
  
  const items = wheel.querySelectorAll('.wheel-item:not(.placeholder)');
  let targetIndex = 0;
  
  // 绑定点击事件：点击即滚动到该位置
  items.forEach((item, index) => {
    // 设置点击事件
    item.onclick = function() {
      wheel.scrollTo({
        top: index * 50, // 50px 是新高度
        behavior: 'smooth'
      });
    };

    if (parseInt(item.dataset.val) === currentStartPos) {
      targetIndex = index;
    }
  });
  
  // 滚动到该位置 (50px 是每项高度)
  // 使用 setTimeout 确保模态框渲染后再滚动，否则 scrollTop 可能无效
  setTimeout(() => {
    wheel.scrollTop = targetIndex * 50;
    checkWheelSelection(); // 手动触发一次高亮更新
  }, 100);
}

// 监听滚轮滚动，更新高亮
function checkWheelSelection() {
  const wheel = document.getElementById('pos-wheel');
  if (!wheel) return;
  
  const itemHeight = 50; // ⚡️ 更新为 50px
  // 计算当前滚动到了第几项 (四舍五入)
  const scrollIndex = Math.round(wheel.scrollTop / itemHeight);
  
  const items = wheel.querySelectorAll('.wheel-item:not(.placeholder)');
  
  items.forEach((item, index) => {
    if (index === scrollIndex) {
      item.classList.add('active');
      currentWheelPos = parseInt(item.dataset.val);
    } else {
      item.classList.remove('active');
    }
  });
}

// 确认选择
function confirmWheelSelection() {
  setStartingPosition(currentWheelPos);
}

/**
 * 设置二传起始位置
 * @param {number} pos - 用户选择的位置 (1-6)
 */
function setStartingPosition(pos) {
  // 计算 offset
  // SETTER_POSITIONS = [1, 6, 5, 4, 3, 2]
  const SETTER_POSITIONS_REF = [1, 6, 5, 4, 3, 2];
  const newOffset = SETTER_POSITIONS_REF.indexOf(pos);
  
  if (newOffset !== -1) {
    gameState.rotationOffset = newOffset;
    console.log(`设置二传起始位置为: ${pos}号位, Offset: ${newOffset}`);
    
    // 关闭模态框
    closeStartPosModal();
    
    // 重新初始化页面（刷新站位）
    initSetterPage();
  }
}

// 点击模态框背景关闭 (扩充原有的 window.onclick)
const originalWindowOnClick = window.onclick;
window.onclick = function(event) {
  if (originalWindowOnClick) originalWindowOnClick(event);
  
  const startModal = document.getElementById('start-pos-modal');
  if (event.target === startModal) {
    closeStartPosModal();
  }
}