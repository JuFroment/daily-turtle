import {
  dateKey,
  appDate,
  levelInfo,
  rankForLevel,
  getTotalXp,
  categoryXp,
  totalSkillPoints,
  globalLevelInfo,
} from "./logic.js";

const STORAGE_KEY = "julien-rpg-tracker-v1";

const defaultCategories = [
  {
    id: crypto.randomUUID(),
    name: "Le Foyer",
    description: "Prendre soin de l'endroit où tu vis.",
  },
  {
    id: crypto.randomUUID(),
    name: "Corps",
    description: "Prendre soin de toi, physiquement.",
  },
  {
    id: crypto.randomUUID(),
    name: "Esprit",
    description: "Prendre soin de ta tête, de ton calme.",
  },
  {
    id: crypto.randomUUID(),
    name: "Cercle proche",
    description: "Prendre soin de tes proches — humains et animaux.",
  },
];

const defaultState = {
  profileName: "Julien",
  categories: defaultCategories,
  quests: [
    {
      id: crypto.randomUUID(),
      title: "Prendre une douche",
      xp: 15,
      categoryId: defaultCategories[1].id,
    },
    {
      id: crypto.randomUUID(),
      title: "Porter des vêtements propres et en bon état",
      xp: 10,
      categoryId: defaultCategories[1].id,
    },
    {
      id: crypto.randomUUID(),
      title: "Faire une action pour la maison",
      xp: 15,
      categoryId: defaultCategories[0].id,
    },
    {
      id: crypto.randomUUID(),
      title: "Créer un moment complice avec son·sa chéri·e",
      xp: 20,
      categoryId: defaultCategories[3].id,
    },
    {
      id: crypto.randomUUID(),
      title: "Manger au moins un repas équilibré",
      xp: 15,
      categoryId: defaultCategories[1].id,
    },
    {
      id: crypto.randomUUID(),
      title: "Faire une pause avant de lancer le PC",
      xp: 10,
      categoryId: defaultCategories[2].id,
    },
  ],
  days: {},
  reviews: {},
  backlog: [],
  toolbox: [
    {
      id: crypto.randomUUID(),
      name: "La carapace à idées",
      type: "checklist",
      items: [],
    },
  ],

  questSort: {},
  settings: {
    decisionTreeEnabled: false,
    routineEnabled: false,
  },
};

const TITLE_TO_CATEGORY = {
  "Prendre une douche": "Corps",
  "Porter des vêtements propres et en bon état": "Corps",
  "Faire une action pour la maison": "Le Foyer",
  "Créer un moment complice avec son·sa chéri·e": "Cercle proche",
  "Manger au moins un repas équilibré": "Corps",
  "Faire une pause avant de lancer le PC": "Esprit",
};

function migrateQuestCategories(quests, categories) {
  const idByName = (name) => categories.find((c) => c.name === name)?.id;
  const fallbackId = idByName("Corps");
  return quests.map((quest) => {
    if (quest.categoryId) return quest;
    const categoryName = TITLE_TO_CATEGORY[quest.title];
    return {
      ...quest,
      categoryId: (categoryName && idByName(categoryName)) || fallbackId,
    };
  });
}

let state = loadState();
let deferredInstallPrompt = null;
let journalPeriod = "today";
let journalCollapsed = false;
let expandedCategoryId = null;
let activeToolboxPageId = null;
let toolboxActiveCell = null;
let renamingPageId = null;
let calendarMonth = new Date();
let viewedDayKey = null;
let viewedWeekKey = null;
let justCheckedBonusId = null;
let previousCategoryLevels = {};
let previousGlobalLevel = null;

function getMonthWeeks(monthDate) {
  const year = monthDate.getUTCFullYear();
  const month = monthDate.getUTCMonth();
  const firstOfMonth = new Date(Date.UTC(year, month, 1));
  const firstDayNum = (firstOfMonth.getUTCDay() + 6) % 7; // lundi = 0
  const gridStart = new Date(firstOfMonth);
  gridStart.setUTCDate(gridStart.getUTCDate() - firstDayNum);
  const lastOfMonth = new Date(Date.UTC(year, month + 1, 0));

  const weeks = [];
  let cursor = new Date(gridStart);
  let reachedEnd = false;
  while (!reachedEnd) {
    const week = [];
    for (let i = 0; i < 7; i++) {
      week.push(new Date(cursor));
      if (cursor.getTime() === lastOfMonth.getTime()) reachedEnd = true;
      cursor.setUTCDate(cursor.getUTCDate() + 1);
    }
    weeks.push(week);
  }
  return weeks;
}

function normalizeState(saved) {
  const categories = saved.categories?.length
    ? saved.categories
    : structuredClone(defaultState.categories);
  const quests = saved.quests?.length
    ? saved.quests
    : structuredClone(defaultState.quests);
  return {
    ...structuredClone(defaultState),
    ...saved,
    categories,
    quests: migrateQuestCategories(quests, categories),
    days: saved.days || {},
    reviews: saved.reviews || {},
    backlog: saved.backlog || [],
    questSort: saved.questSort || {},
    toolbox: migrateTableCells(migrateBacklogToToolbox(saved)),
    settings: {
      ...structuredClone(defaultState.settings),
      ...(saved.settings || {}),
    },
  };
}

function migrateBacklogToToolbox(saved) {
  if (saved.toolbox) return saved.toolbox;
  const backlog = saved.backlog || [];
  return [
    {
      id: crypto.randomUUID(),
      name: "La carapace à idées",
      type: "checklist",
      items: backlog.map((item) => ({
        id: item.id,
        text: item.title,
        done: item.done,
      })),
    },
  ];
}

function migrateTableCells(toolbox) {
  toolbox.forEach((page) => {
    if (page.type !== "table") return;
    page.rows = page.rows.map((row) =>
      row.map((cell) => {
        const base =
          typeof cell === "string"
            ? { text: cell, bold: false, italic: false, color: "" }
            : cell;
        return { textColor: "", ...base };
      }),
    );
  });
  return toolbox;
}

function loadState() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (!saved) return structuredClone(defaultState);
    return normalizeState(saved);
  } catch {
    return structuredClone(defaultState);
  }
}

function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function currentDay() {
  const key = dateKey();
  if (!state.days[key]) {
    state.days[key] = { completed: [], initiative: "" };
  }
  return state.days[key];
}

function renderCategories() {
  const container = document.querySelector("#categoryList");
  container.innerHTML = "";
  const day = currentDay();

  state.categories.forEach((category) => {
    const categoryQuests = state.quests.filter(
      (q) => q.categoryId === category.id,
    );
    const info = levelInfo(categoryXp(state.days, state.quests, category.id));
    const isExpanded = expandedCategoryId === category.id;
    const previousLevel = previousCategoryLevels[category.id];
    const justLeveledUp =
      previousLevel !== undefined && info.level > previousLevel;
    previousCategoryLevels[category.id] = info.level;
    const card = document.createElement("div");
    card.className = `category-card ${isExpanded ? "expanded" : ""}`;

    const inner = document.createElement("div");
    inner.className = `category-card-inner${justLeveledUp ? " level-up-flash" : ""}`;

    const header = document.createElement("button");
    header.id = `category-${category.id}`;
    header.type = "button";
    header.className = "category-header";
    header.innerHTML = `
  <div class="category-header-main">
    <span class="category-name">${escapeHtml(category.name)}</span>
    <div class="category-mini-progress">
      <div class="category-mini-progress-bar" style="width: ${info.percent}%"></div>
    </div>
  </div>
        <span class="category-level">Niv. ${info.level}</span>`;
    header.addEventListener("click", () => {
      expandedCategoryId = isExpanded ? null : category.id;
      renderCategories();
      document.getElementById(`category-${category.id}`)?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
    });
    inner.appendChild(header);

    if (isExpanded) {
      const body = document.createElement("div");
      body.className = "category-body";
      body.innerHTML = `<p class="muted category-description">${escapeHtml(category.description)}</p>`;

      const sortOrder = state.questSort[category.id];
      const isDesc = sortOrder === "desc";
      const ascIcon = `<svg viewBox="0 0 24 20" width="24" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 16V4M4 4L1 7M4 4l3 3"/><line x1="12" y1="6" x2="16" y2="6"/><line x1="12" y1="10" x2="18" y2="10"/><line x1="12" y1="14" x2="20" y2="14"/></svg>`;
      const descIcon = `<svg viewBox="0 0 24 20" width="24" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 4v12M4 16l-3-3M4 16l3-3"/><line x1="12" y1="6" x2="20" y2="6"/><line x1="12" y1="10" x2="18" y2="10"/><line x1="12" y1="14" x2="16" y2="14"/></svg>`;

      body.innerHTML = `
        <div class="category-body-header row between">
          <p class="muted category-description">${escapeHtml(category.description)}</p>
          <div class="quest-sort-control row">
            <span class="quest-sort-label">XP</span>
            <button type="button" class="quest-sort-btn ${sortOrder ? "active" : ""}" aria-label="Trier par XP" title="Trier par XP">
              ${isDesc ? descIcon : ascIcon}
            </button>
          </div>
        </div>`;

      body.querySelector(".quest-sort-btn").addEventListener("click", () => {
        state.questSort[category.id] = isDesc ? "asc" : "desc";
        saveState();
        renderCategories();
      });

      const sortedQuests = sortOrder
        ? [...categoryQuests].sort((a, b) =>
            sortOrder === "asc" ? a.xp - b.xp : b.xp - a.xp,
          )
        : categoryQuests;

      const list = document.createElement("div");
      list.className = "quest-list";
      sortedQuests.forEach((quest) => {
        const isDone = day.completed.includes(quest.id);
        const isBonusDone = (day.bonusCompleted || []).includes(quest.id);
        const label = document.createElement("label");
        label.className = `quest ${isDone ? "done" : ""}`;
        label.innerHTML = `
      <input type="checkbox" ${isDone ? "checked" : ""} aria-label="${escapeHtml(quest.title)}" />
      <span class="quest-title clickable">${escapeHtml(quest.title)}</span>
      <span class="quest-xp">+${quest.xp} XP</span>`;
        label.querySelector("input").addEventListener("change", (event) => {
          const todayData = currentDay();
          if (event.target.checked) {
            if (!todayData.completed.includes(quest.id))
              todayData.completed.push(quest.id);
          } else {
            todayData.completed = todayData.completed.filter(
              (id) => id !== quest.id,
            );
            todayData.bonusCompleted = (todayData.bonusCompleted || []).filter(
              (id) => id !== quest.id,
            );
          }
          saveState();
          render();
        });
        list.appendChild(label);

        label
          .querySelector(".quest-title")
          .addEventListener("click", (event) => {
            event.preventDefault();
            openQuestDetail(quest);
          });

        if (quest.bonusLabel && isDone) {
          const bonusLabel = document.createElement("label");
          bonusLabel.className = `quest quest-bonus ${isBonusDone ? "done" : ""}`;
          bonusLabel.innerHTML = `
      <input type="checkbox" ${isBonusDone ? "checked" : ""} aria-label="${escapeHtml(quest.bonusLabel)}" />
      <span class="quest-title">${escapeHtml(quest.bonusLabel)}</span>
      <span class="quest-xp">+${quest.bonusXp} XP</span>`;
          bonusLabel
            .querySelector("input")
            .addEventListener("change", (event) => {
              const todayData = currentDay();
              if (!todayData.bonusCompleted) todayData.bonusCompleted = [];
              if (event.target.checked) {
                if (!todayData.bonusCompleted.includes(quest.id))
                  todayData.bonusCompleted.push(quest.id);
                justCheckedBonusId = quest.id;
              } else {
                todayData.bonusCompleted = todayData.bonusCompleted.filter(
                  (id) => id !== quest.id,
                );
              }
              saveState();
              render();
            });
          if (quest.id === justCheckedBonusId) {
            bonusLabel.classList.add("sparkle");
            justCheckedBonusId = null;
          }
          list.appendChild(bonusLabel);
        }
      });

      body.appendChild(list);
      inner.appendChild(body);
    }

    card.appendChild(inner);
    container.appendChild(card);
  });
}

function render() {
  const today = appDate();
  document.querySelector("#todayLabel").textContent = today.toLocaleDateString(
    "fr-FR",
    { weekday: "long", day: "numeric", month: "long" },
  );
  document.querySelector("#playerTitle").textContent = state.profileName;
  const totalXp = getTotalXp(state.days, state.quests);
  document.querySelector("#totalXp").textContent = totalXp;
  const info = globalLevelInfo(
    totalSkillPoints(state.days, state.quests, state.categories),
  );
  if (previousGlobalLevel !== null && info.level > previousGlobalLevel) {
    window.scrollTo({ top: 0, behavior: "smooth" });
    const waitForScrollTop = () => {
      if (window.scrollY > 0) {
        requestAnimationFrame(waitForScrollTop);
        return;
      }
      const badge = document.querySelector(".level-badge");
      const frog = document.querySelector(".frog-icon");
      badge.classList.add("global-level-up");
      frog.classList.add("frog-hop");
      setTimeout(() => {
        badge.classList.remove("global-level-up");
        frog.classList.remove("frog-hop");
      }, 900);
    };
    requestAnimationFrame(waitForScrollTop);
  }
  previousGlobalLevel = info.level;
  document.querySelector("#levelValue").textContent = info.level;
  document.querySelector("#rankLabel").textContent = rankForLevel(info.level);
  document.querySelector("#xpLabel").textContent =
    `${info.current} / ${info.needed} montées de compétence`;
  document.querySelector("#nextLevelLabel").textContent =
    `${info.needed - info.current} montée(s) de compétence pour le niveau suivant`;
  document.querySelector("#xpBar").style.width = `${info.percent}%`;

  const day = currentDay();
  document.querySelector("#todayScore").textContent =
    `${day.completed.length}/${state.quests.length}`;
  document.querySelector("#activeDays").textContent = Object.values(
    state.days,
  ).filter((d) => (d.completed?.length || 0) > 0).length;

  renderCategories();

  document.querySelector("#initiativeNote").value = day.initiative || "";
  renderWeek();
  loadReview();
  renderToolbox();
  renderJournal();
}

function daysSinceFirstUse() {
  const keys = Object.keys(state.days).sort();
  if (!keys.length) return 1;
  const first = new Date(keys[0]);
  const today = new Date();
  const diffDays = Math.floor((today - first) / 86400000);
  return diffDays + 1;
}

function renderWeek() {
  const grid = document.querySelector("#weekGrid");
  grid.innerHTML = "";
  let completed = 0;
  let possible = 0;

  const visibleDays = Math.min(daysSinceFirstUse(), 7);

  for (let offset = visibleDays - 1; offset >= 0; offset--) {
    const date = new Date();
    date.setDate(date.getDate() - offset);
    const key = dateKey(date);
    const day = state.days[key] || { completed: [] };
    const count = day.completed?.length || 0;
    completed += count;
    possible += state.quests.length;

    const percent = state.quests.length
      ? Math.round((count / state.quests.length) * 100)
      : 0;
    const cell = document.createElement("div");
    cell.className = "day-cell";
    if (offset === 0) cell.classList.add("today");
    const opacity = 0.08 + percent / 180;

    if (percent > 0) {
      cell.classList.add("active");
      cell.style.background = `rgb(var(--activity-rgb) / ${opacity})`;
    }
    cell.innerHTML = `
      <strong>${date.toLocaleDateString("fr-FR", { weekday: "short" }).replace(".", "")}</strong>
      <span>${count}/${state.quests.length}</span>`;
    grid.appendChild(cell);
  }

  document.querySelector("#weekPercent").textContent = possible
    ? `${Math.round((completed / possible) * 100)} %`
    : "0 %";
}

function renderToolbox() {
  if (
    !activeToolboxPageId ||
    !state.toolbox.some((p) => p.id === activeToolboxPageId)
  ) {
    activeToolboxPageId = state.toolbox[0]?.id || null;
  }

  const tabsEl = document.querySelector("#toolboxTabs");
  tabsEl.innerHTML = "";

  state.toolbox.forEach((page) => {
    const isActive = page.id === activeToolboxPageId;

    if (isActive && renamingPageId === page.id) {
      const input = document.createElement("input");
      input.type = "text";
      input.className = "toolbox-tab-input";
      input.value = page.name;
      const commit = () => {
        const name = input.value.trim();
        if (name) page.name = name;
        renamingPageId = null;
        saveState();
        renderToolbox();
      };
      input.addEventListener("blur", commit);
      input.addEventListener("keydown", (event) => {
        if (event.key === "Enter") input.blur();
      });
      tabsEl.appendChild(input);
      requestAnimationFrame(() => input.focus());
      return;
    }

    if (isActive && state.toolbox.length > 1) {
      const deleteBtn = document.createElement("button");
      deleteBtn.type = "button";
      deleteBtn.className = "text-btn";
      deleteBtn.textContent = "✕";
      deleteBtn.setAttribute("aria-label", "Supprimer la page");
      deleteBtn.addEventListener("click", () => {
        state.toolbox = state.toolbox.filter((p) => p.id !== page.id);
        activeToolboxPageId = null;
        saveState();
        renderToolbox();
      });
      tabsEl.appendChild(deleteBtn);
    }

    const tab = document.createElement("button");
    tab.type = "button";
    tab.className = `journal-filter-btn ${isActive ? "active" : ""}`;
    tab.textContent = page.name;
    tab.addEventListener("click", () => {
      activeToolboxPageId = page.id;
      renderToolbox();
    });
    tabsEl.appendChild(tab);

    if (isActive) {
      const renameBtn = document.createElement("button");
      renameBtn.type = "button";
      renameBtn.className = "text-btn";
      renameBtn.textContent = "✎";
      renameBtn.setAttribute("aria-label", "Renommer la page");
      renameBtn.addEventListener("click", () => {
        renamingPageId = page.id;
        renderToolbox();
      });
      tabsEl.appendChild(renameBtn);
    }
  });

  const addPageTabBtn = document.createElement("button");
  addPageTabBtn.type = "button";
  addPageTabBtn.className = "text-btn";
  addPageTabBtn.classList.add("toolbox-add-page-btn");
  addPageTabBtn.textContent = "+";
  addPageTabBtn.setAttribute("aria-label", "Nouvelle page");
  addPageTabBtn.addEventListener("click", () => {
    document.querySelector("#newPageNameInput").value = "";
    document.querySelector("#newPageTypeInput").value = "checklist";
    document.querySelector("#newPageDialog").showModal();
  });
  tabsEl.appendChild(addPageTabBtn);

  const pageEl = document.querySelector("#toolboxPage");
  pageEl.innerHTML = "";
  const activePage = state.toolbox.find((p) => p.id === activeToolboxPageId);
  if (activePage) {
    if (activePage.type === "checklist") {
      pageEl.appendChild(renderChecklistBlockBody(activePage));
    }
    if (activePage.type === "text") {
      pageEl.appendChild(renderTextBlockBody(activePage));
    }
    if (activePage.type === "list") {
      pageEl.appendChild(renderListBlockBody(activePage));
    }
    if (activePage.type === "table") {
      pageEl.appendChild(renderTableBlockBody(activePage));
    }
  }
}

function renderChecklistBlockBody(block) {
  const wrap = document.createElement("div");

  const form = document.createElement("form");
  form.className = "backlog-form";
  form.innerHTML = `<input type="text" placeholder="Ajouter un item…" /><button type="submit">Ajouter</button>`;
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const input = form.querySelector("input");
    const text = input.value.trim();
    if (!text) return;
    block.items.push({ id: crypto.randomUUID(), text, done: false });
    saveState();
    renderToolbox();
  });
  wrap.appendChild(form);

  const activeList = document.createElement("div");
  activeList.className = "backlog-list";
  const doneSection = document.createElement("div");
  doneSection.className = "backlog-done-section";
  doneSection.innerHTML = `<p class="backlog-done-label">Archivé dans la carapace !</p>`;
  const doneList = document.createElement("div");
  doneList.className = "backlog-list";
  doneSection.appendChild(doneList);

  const renderItem = (item, container) => {
    const row = document.createElement("div");
    row.className = `backlog-item ${item.done ? "done" : ""}`;
    row.innerHTML = `
      <label>
        <input type="checkbox" ${item.done ? "checked" : ""} aria-label="${escapeHtml(item.text)}" />
        <span>${escapeHtml(item.text)}</span>
      </label>
      <button type="button" class="text-btn" aria-label="Supprimer">✕</button>`;
    row.querySelector("input").addEventListener("change", (event) => {
      item.done = event.target.checked;
      saveState();
      renderToolbox();
    });
    row.querySelector("button").addEventListener("click", () => {
      block.items = block.items.filter((i) => i.id !== item.id);
      saveState();
      renderToolbox();
    });
    container.appendChild(row);
  };

  block.items.forEach((item) =>
    renderItem(item, item.done ? doneList : activeList),
  );

  wrap.appendChild(activeList);
  doneSection.classList.toggle("hidden", doneList.children.length === 0);
  wrap.appendChild(doneSection);

  return wrap;
}

function renderTextBlockBody(block) {
  const textarea = document.createElement("textarea");
  textarea.rows = 3;
  textarea.placeholder = "Écris ce que tu veux…";
  textarea.value = block.content || "";
  textarea.addEventListener("change", () => {
    block.content = textarea.value;
    saveState();
  });
  return textarea;
}

function renderListBlockBody(page) {
  const wrap = document.createElement("div");

  const form = document.createElement("form");
  form.className = "backlog-form";
  form.innerHTML = `<input type="text" placeholder="Ajouter une ligne…" /><button type="submit">Ajouter</button>`;
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const input = form.querySelector("input");
    const text = input.value.trim();
    if (!text) return;
    page.items.push(text);
    saveState();
    renderToolbox();
  });
  wrap.appendChild(form);

  const list = document.createElement("ul");
  list.className = "toolbox-list";
  page.items.forEach((text, index) => {
    const li = document.createElement("li");
    li.innerHTML = `<span>${escapeHtml(text)}</span><button type="button" class="text-btn" aria-label="Supprimer">✕</button>`;
    li.querySelector("button").addEventListener("click", () => {
      page.items.splice(index, 1);
      saveState();
      renderToolbox();
    });
    list.appendChild(li);
  });
  wrap.appendChild(list);

  return wrap;
}

function renderTableBlockBody(page) {
  const wrap = document.createElement("div");
  wrap.className = "toolbox-table-wrap";

  if (toolboxActiveCell && !page.rows.flat().includes(toolboxActiveCell)) {
    toolboxActiveCell = null;
  }

  const toolbar = document.createElement("div");
  toolbar.className = "row toolbox-table-toolbar";

  const boldBtn = document.createElement("button");
  boldBtn.type = "button";
  boldBtn.className = `toolbox-cell-btn ${toolboxActiveCell?.bold ? "active" : ""}`;
  boldBtn.textContent = "G";
  boldBtn.setAttribute("aria-label", "Gras");
  boldBtn.disabled = !toolboxActiveCell;
  boldBtn.addEventListener("click", () => {
    if (!toolboxActiveCell) return;
    toolboxActiveCell.bold = !toolboxActiveCell.bold;
    saveState();
    renderToolbox();
  });
  toolbar.appendChild(boldBtn);

  const italicBtn = document.createElement("button");
  italicBtn.type = "button";
  italicBtn.className = `toolbox-cell-btn ${toolboxActiveCell?.italic ? "active" : ""}`;
  italicBtn.textContent = "I";
  italicBtn.setAttribute("aria-label", "Italique");
  italicBtn.disabled = !toolboxActiveCell;
  italicBtn.addEventListener("click", () => {
    if (!toolboxActiveCell) return;
    toolboxActiveCell.italic = !toolboxActiveCell.italic;
    saveState();
    renderToolbox();
  });
  toolbar.appendChild(italicBtn);

  const colorInput = document.createElement("input");
  colorInput.type = "color";
  colorInput.className = "toolbox-cell-color";
  colorInput.value = toolboxActiveCell?.color || "#f5ebd3";
  colorInput.disabled = !toolboxActiveCell;
  colorInput.addEventListener("change", () => {
    if (!toolboxActiveCell) return;
    toolboxActiveCell.color = colorInput.value;
    saveState();
    renderToolbox();
  });
  const bgColorLabel = document.createElement("span");
  bgColorLabel.textContent = "Fond";
  bgColorLabel.className = "toolbox-cell-color-label";
  toolbar.appendChild(bgColorLabel);
  toolbar.appendChild(colorInput);

  const textColorInput = document.createElement("input");
  textColorInput.type = "color";
  textColorInput.className = "toolbox-cell-color";
  textColorInput.value = toolboxActiveCell?.textColor || "#2e2013";
  textColorInput.disabled = !toolboxActiveCell;
  textColorInput.title = "Couleur du texte";
  textColorInput.addEventListener("change", () => {
    if (!toolboxActiveCell) return;
    toolboxActiveCell.textColor = textColorInput.value;
    saveState();
    renderToolbox();
  });
  const textColorLabel = document.createElement("span");
  textColorLabel.textContent = "Texte";
  textColorLabel.className = "toolbox-cell-color-label";
  toolbar.appendChild(textColorLabel);
  toolbar.appendChild(textColorInput);

  const resetBtn = document.createElement("button");
  resetBtn.type = "button";
  resetBtn.className = "text-btn";
  resetBtn.textContent = "Réinitialiser";
  resetBtn.disabled = !toolboxActiveCell;
  resetBtn.addEventListener("click", () => {
    if (!toolboxActiveCell) return;
    toolboxActiveCell.bold = false;
    toolboxActiveCell.italic = false;
    toolboxActiveCell.color = "";
    toolboxActiveCell.textColor = "";
    saveState();
    renderToolbox();
  });
  toolbar.appendChild(resetBtn);

  wrap.appendChild(toolbar);

  const table = document.createElement("table");
  table.className = "toolbox-table";

  page.rows.forEach((row, rowIndex) => {
    const tr = document.createElement("tr");
    row.forEach((cell) => {
      const td = document.createElement("td");
      td.style.backgroundColor = cell.color || "";
      if (cell === toolboxActiveCell) td.classList.add("active-cell");

      const input = document.createElement("input");
      input.type = "text";
      input.value = cell.text;
      input.style.fontWeight = cell.bold ? "700" : "400";
      input.style.fontStyle = cell.italic ? "italic" : "normal";
      input.style.color = cell.textColor || "";
      input.addEventListener("focus", () => {
        toolboxActiveCell = cell;
        document
          .querySelectorAll(".toolbox-table td.active-cell")
          .forEach((el) => el.classList.remove("active-cell"));
        td.classList.add("active-cell");
        boldBtn.disabled = false;
        italicBtn.disabled = false;
        colorInput.disabled = false;
        textColorInput.disabled = false;
        resetBtn.disabled = false;
        boldBtn.classList.toggle("active", !!cell.bold);
        italicBtn.classList.toggle("active", !!cell.italic);
        colorInput.value = cell.color || "#f5ebd3";
        textColorInput.value = cell.textColor || "#2e2013";
      });
      input.addEventListener("change", () => {
        cell.text = input.value;
        saveState();
      });
      td.appendChild(input);

      tr.appendChild(td);
    });
    const rowActionTd = document.createElement("td");
    if (page.rows.length > 1) {
      const deleteRowBtn = document.createElement("button");
      deleteRowBtn.type = "button";
      deleteRowBtn.className = "text-btn";
      deleteRowBtn.textContent = "✕";
      deleteRowBtn.setAttribute("aria-label", "Supprimer la ligne");
      deleteRowBtn.addEventListener("click", () => {
        page.rows.splice(rowIndex, 1);
        saveState();
        renderToolbox();
      });
      rowActionTd.appendChild(deleteRowBtn);
    }
    tr.appendChild(rowActionTd);
    table.appendChild(tr);
  });

  wrap.appendChild(table);

  const actions = document.createElement("div");
  actions.className = "row toolbox-table-actions";

  const addRowBtn = document.createElement("button");
  addRowBtn.type = "button";
  addRowBtn.className = "secondary";
  addRowBtn.textContent = "+ Ligne";
  addRowBtn.addEventListener("click", () => {
    const columnCount = page.rows[0]?.length || 1;
    page.rows.push(
      Array.from({ length: columnCount }, () => ({
        text: "",
        bold: false,
        italic: false,
        color: "",
        textColor: "",
      })),
    );
    saveState();
    renderToolbox();
  });
  actions.appendChild(addRowBtn);

  const addColBtn = document.createElement("button");
  addColBtn.type = "button";
  addColBtn.className = "secondary";
  addColBtn.textContent = "+ Colonne";
  addColBtn.addEventListener("click", () => {
    page.rows.forEach((row) =>
      row.push({
        text: "",
        bold: false,
        italic: false,
        color: "",
        textColor: "",
      }),
    );
    saveState();
    renderToolbox();
  });
  actions.appendChild(addColBtn);

  if (page.rows[0]?.length > 1) {
    const removeColBtn = document.createElement("button");
    removeColBtn.type = "button";
    removeColBtn.className = "text-btn";
    removeColBtn.textContent = "− Colonne";
    removeColBtn.addEventListener("click", () => {
      page.rows.forEach((row) => row.pop());
      saveState();
      renderToolbox();
    });
    actions.appendChild(removeColBtn);
  }

  wrap.appendChild(actions);

  return wrap;
}

function reviewKey(date = new Date()) {
  const d = new Date(
    Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()),
  );
  const dayNum = (d.getUTCDay() + 6) % 7; // lundi = 0
  d.setUTCDate(d.getUTCDate() - dayNum + 3); // jeudi de cette semaine
  const firstThursday = new Date(Date.UTC(d.getUTCFullYear(), 0, 4));
  const firstThursdayDayNum = (firstThursday.getUTCDay() + 6) % 7;
  firstThursday.setUTCDate(
    firstThursday.getUTCDate() - firstThursdayDayNum + 3,
  );
  const week = 1 + Math.round((d - firstThursday) / (7 * 86400000));
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}

function startOfIsoWeek(weekKey) {
  const [year, week] = weekKey.split("-W").map(Number);
  const jan4 = new Date(Date.UTC(year, 0, 4));
  const jan4DayNum = (jan4.getUTCDay() + 6) % 7;
  const monday = new Date(jan4);
  monday.setUTCDate(jan4.getUTCDate() - jan4DayNum + (week - 1) * 7);
  return monday;
}

function loadReview() {
  const review = state.reviews[reviewKey()] || {};
  document.querySelector("#proudInput").value = review.proud || "";
  document.querySelector("#obstacleInput").value = review.obstacle || "";
  document.querySelector("#priorityInput").value = review.priority || "";
}

function getPeriodStart(period) {
  const now = new Date();
  if (period === "month")
    return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  if (period === "year") return new Date(Date.UTC(now.getUTCFullYear(), 0, 1));

  const cutoff = new Date();
  cutoff.setUTCHours(0, 0, 0, 0);
  cutoff.setUTCDate(cutoff.getUTCDate() - (period === "week" ? 7 : 0));
  return cutoff;
}

function dailyChronicleTitle(dateStr) {
  const date = new Date(dateStr);
  return `Chronique du ${date.toLocaleDateString("fr-FR", { day: "numeric", month: "long" })}`;
}

function weeklyChronicleTitle(mondayDateStr) {
  const monday = new Date(mondayDateStr);
  const sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);

  const sameMonth = monday.getMonth() === sunday.getMonth();
  const mondayLabel = monday.toLocaleDateString(
    "fr-FR",
    sameMonth ? { day: "numeric" } : { day: "numeric", month: "long" },
  );
  const sundayLabel = sunday.toLocaleDateString("fr-FR", {
    day: "numeric",
    month: "long",
  });

  return `Chronique du ${mondayLabel} au ${sundayLabel}`;
}

function periodChronicleTitle(period) {
  const now = new Date();
  if (period === "month") {
    const monthName = now.toLocaleDateString("fr-FR", { month: "long" });
    const prefix = /^[aeiouéèêëàâäîïôöûü]/i.test(monthName) ? "d'" : "de ";
    return `Chronique du mois ${prefix}${monthName}`;
  }
  return `Chronique de l'année ${now.getFullYear()}`;
}

function getPeriodSummary(period) {
  const cutoff = getPeriodStart(period);
  let activeDays = 0;
  let xp = 0;

  Object.entries(state.days).forEach(([key, day]) => {
    if (new Date(key) < cutoff) return;
    const completed = day.completed || [];
    if (completed.length) activeDays++;
    xp += completed.reduce((sum, id) => {
      const quest = state.quests.find((q) => q.id === id);
      return sum + (quest?.xp || 0);
    }, 0);
  });

  const reviewsCount = Object.keys(state.reviews).filter(
    (key) => startOfIsoWeek(key) >= cutoff,
  ).length;

  return { activeDays, xp, reviewsCount };
}

function getQuestPeriodCount(questId, period) {
  const cutoff = getPeriodStart(period);
  let count = 0;
  Object.entries(state.days).forEach(([key, day]) => {
    if (new Date(key) < cutoff) return;
    if ((day.completed || []).includes(questId)) count++;
  });
  return count;
}

function openQuestDetail(quest) {
  document.querySelector("#questDetailTitle").innerHTML =
    `${escapeHtml(quest.title)} <span class="quest-xp">+${quest.xp} XP</span>`;

  const bonusEl = document.querySelector("#questDetailBonus");
  if (quest.bonusLabel) {
    bonusEl.textContent = `Bonus : ${quest.bonusLabel} (+${quest.bonusXp} XP)`;
    bonusEl.classList.remove("hidden");
  } else {
    bonusEl.classList.add("hidden");
  }

  document.querySelector("#questDetailWeek").textContent = getQuestPeriodCount(
    quest.id,
    "week",
  );
  document.querySelector("#questDetailMonth").textContent = getQuestPeriodCount(
    quest.id,
    "month",
  );

  const dividerEl = document.querySelector("#questDetailDivider");
  const descEl = document.querySelector("#questDetailDescription");
  if (quest.description) {
    descEl.textContent = quest.description;
    descEl.classList.remove("hidden");
    dividerEl.classList.remove("hidden");
  } else {
    descEl.classList.add("hidden");
    dividerEl.classList.add("hidden");
  }

  document.querySelector("#questDetailDialog").showModal();
}

document.querySelector("#closeQuestDetailBtn").addEventListener("click", () => {
  document.querySelector("#questDetailDialog").close();
});

function renderJournal() {
  const list = document.querySelector("#journalList");
  list.classList.toggle("hidden", journalCollapsed);
  if (journalCollapsed) return;

  list.innerHTML = "";
  const item = document.createElement("div");
  item.className = "journal-entry";

  if (journalPeriod === "today") {
    const key = viewedDayKey || dateKey();
    const today = state.days[key] || { completed: [], initiative: "" };
    const backLink = viewedDayKey
      ? `<button type="button" class="text-btn journal-back-btn" data-back="today">← Revenir à aujourd'hui</button>`
      : "";
    const completedQuests = (today.completed || [])
      .map((id) => state.quests.find((q) => q.id === id))
      .filter(Boolean);
    const questsSection = completedQuests.length
      ? `<ul class="journal-quest-list">${completedQuests
          .map(
            (quest) =>
              `<li>${escapeHtml(quest.title)} <span class="quest-xp">+${quest.xp} XP</span></li>`,
          )
          .join("")}</ul>`
      : `<p class="muted">Aucune quête accomplie ${viewedDayKey ? "ce jour" : "aujourd'hui"}.</p>`;
    const questsHtml = `
      <div class="journal-quest-divider"><span>Quêtes accomplies</span></div>
      ${questsSection}`;
    const chronicleHtml = today.initiative
      ? `<p>${escapeHtml(today.initiative)}</p>`
      : `<p class="muted">Rien à afficher pour ${viewedDayKey ? "ce jour" : "aujourd'hui"}.</p>`;
    item.innerHTML = `
      ${backLink}
      <p class="journal-entry-title">${dailyChronicleTitle(key)}</p>
      ${chronicleHtml}
      ${questsHtml}`;
  } else if (journalPeriod === "week") {
    const key = viewedWeekKey || reviewKey();
    const review = state.reviews[key];
    const backLink = viewedWeekKey
      ? `<button type="button" class="text-btn journal-back-btn" data-back="week">← Revenir à cette semaine</button>`
      : "";
    if (review) {
      item.innerHTML = `
      ${backLink}
      <p class="journal-entry-title">${weeklyChronicleTitle(startOfIsoWeek(key).toISOString().slice(0, 10))}</p>
      <p><strong>Fierté :</strong> ${escapeHtml(review.proud || "—")}</p>
      <p><strong>Obstacle :</strong> ${escapeHtml(review.obstacle || "—")}</p>
      <p><strong>Priorité :</strong> ${escapeHtml(review.priority || "—")}</p>`;
    } else {
      item.innerHTML = `${backLink}<p class="muted">Rien à afficher pour ${viewedWeekKey ? "cette semaine-là" : "cette semaine"}.</p>`;
    }
  } else {
    const summary = getPeriodSummary(journalPeriod);
    item.innerHTML = `
      <p class="journal-entry-title">${periodChronicleTitle(journalPeriod)}</p>
      <p>${summary.activeDays} jour(s) actif(s), ${summary.reviewsCount} bilan(s) hebdo, ${summary.xp} XP gagné.</p>`;
  }

  const todayBtn = document.querySelector(
    '.journal-filter-btn[data-period="today"]',
  );
  todayBtn.textContent = viewedDayKey
    ? new Date(viewedDayKey).toLocaleDateString("fr-FR", {
        day: "numeric",
        month: "long",
      })
    : "Aujourd'hui";

  const weekBtn = document.querySelector(
    '.journal-filter-btn[data-period="week"]',
  );
  weekBtn.textContent = viewedWeekKey
    ? `S${viewedWeekKey.split("-W")[1]}`
    : "1 semaine";

  list.appendChild(item);
}

function openQuestEditor() {
  const editor = document.querySelector("#categoryEditor");
  editor.innerHTML = "";
  state.categories.forEach((category) => {
    const group = addCategoryEditorGroup(category);
    const questContainer = group.querySelector(".category-quest-editor");
    state.quests
      .filter((q) => q.categoryId === category.id)
      .forEach((quest) => addEditorRow(quest, questContainer));
  });
  document.querySelector("#questDialog").showModal();
}

function renderPastJournalCalendar() {
  document.querySelector("#calendarMonthLabel").textContent =
    calendarMonth.toLocaleDateString("fr-FR", {
      month: "long",
      year: "numeric",
    });

  const weeks = getMonthWeeks(calendarMonth);
  const month = calendarMonth.getUTCMonth();
  const weekdayLabels = ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"];

  let html = `<div class="calendar-grid">
    <div class="calendar-cell calendar-header"></div>
    ${weekdayLabels.map((d) => `<div class="calendar-cell calendar-header">${d}</div>`).join("")}`;

  weeks.forEach((week) => {
    const wKey = reviewKey(week[0]);
    const hasReview = Boolean(state.reviews[wKey]);
    const weekNum = wKey.split("-W")[1];
    html += `<button type="button" class="calendar-cell calendar-week ${hasReview ? "has-entry" : ""}" data-week-key="${wKey}" ${hasReview ? "" : "disabled"}>S${weekNum}</button>`;

    week.forEach((day) => {
      const inMonth = day.getUTCMonth() === month;
      const dKey = day.toISOString().slice(0, 10);
      const dayData = state.days[dKey];
      const hasQuests = inMonth && Boolean(dayData?.completed?.length);
      const hasNote = inMonth && Boolean(dayData?.initiative);
      let stateClass = "";
      if (hasQuests && hasNote) stateClass = "has-quests-and-note";
      else if (hasQuests) stateClass = "has-quests";
      else if (hasNote) stateClass = "has-entry";
      const isSelectable = hasQuests || hasNote;
      html += `<button type="button" class="calendar-cell calendar-day ${inMonth ? "" : "outside"} ${stateClass}" data-day-key="${dKey}" ${isSelectable ? "" : "disabled"}>${day.getUTCDate()}</button>`;
    });
  });

  html += `</div>`;
  document.querySelector("#pastJournalCalendar").innerHTML = html;
}

function addCategoryEditorGroup(
  category = { id: crypto.randomUUID(), name: "", description: "" },
) {
  const group = document.createElement("div");
  group.className = "category-editor-group";
  group.dataset.id = category.id;
  group.innerHTML = `
    <div class="row between">
      <input type="text" class="category-name-input" value="${escapeHtml(category.name)}" placeholder="Nom de la catégorie" />
      <button type="button" class="danger delete-category-btn">Supprimer la catégorie</button>
    </div>
    <textarea class="category-description-input" rows="2" placeholder="Description de la catégorie">${escapeHtml(category.description)}</textarea>
    <div class="category-quest-editor"></div>
    <button type="button" class="secondary add-quest-to-category-btn">Ajouter une quête</button>`;

  group
    .querySelector(".delete-category-btn")
    .addEventListener("click", () => group.remove());
  group
    .querySelector(".add-quest-to-category-btn")
    .addEventListener("click", () => {
      addEditorRow(undefined, group.querySelector(".category-quest-editor"));
    });

  document.querySelector("#categoryEditor").appendChild(group);
  return group;
}

function addEditorRow(
  quest = {
    id: crypto.randomUUID(),
    title: "",
    xp: 10,
    description: "",
    bonusLabel: "",
    bonusXp: 0,
  },
  container,
) {
  const row = document.createElement("div");
  row.className = "editor-row";
  row.dataset.id = quest.id;
  row.innerHTML = `
    <div class="editor-row-main">
      <input type="text" class="quest-title-input" value="${escapeHtml(quest.title)}" placeholder="Nom de la quête" />
      <input type="number" class="quest-xp-input" min="1" max="100" value="${quest.xp}" aria-label="Points d'expérience" />
      <button type="button" class="danger">Supprimer</button>
    </div>
    <textarea class="quest-description-input" rows="2" placeholder="Description (optionnel)">${escapeHtml(quest.description || "")}</textarea>
    <div class="editor-row-bonus">
      <input type="text" class="quest-bonus-label-input" value="${escapeHtml(quest.bonusLabel || "")}" placeholder="Bonus (optionnel)" />
      <input type="number" class="quest-bonus-xp-input" min="0" max="100" value="${quest.bonusXp || 0}" aria-label="XP bonus" />
    </div>`;
  row.querySelector("button").addEventListener("click", () => row.remove());
  container.appendChild(row);
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

document.querySelector("#editProfileBtn").addEventListener("click", () => {
  const input = document.querySelector("#profileNameInput");

  input.value = state.profileName;
  document.querySelector("#profileDialog").showModal();
  input.focus();
});

document.querySelector("#profileForm").addEventListener("submit", (event) => {
  if (event.submitter?.value === "cancel") {
    return;
  }

  event.preventDefault();

  const input = document.querySelector("#profileNameInput");
  const profileName = input.value.trim();

  if (!profileName) {
    input.value = "";
    input.reportValidity();
    return;
  }

  state.profileName = profileName;
  saveState();

  document.querySelector("#profileDialog").close();
  render();
});

document.querySelector("#settingsBtn").addEventListener("click", () => {
  document.querySelector("#decisionTreeToggle").checked =
    state.settings.decisionTreeEnabled;
  document.querySelector("#routineToggle").checked =
    state.settings.routineEnabled;
  document.querySelector("#settingsDialog").showModal();
});

document
  .querySelector("#decisionTreeToggle")
  .addEventListener("change", (event) => {
    state.settings.decisionTreeEnabled = event.target.checked;
    saveState();
  });

document.querySelector("#routineToggle").addEventListener("change", (event) => {
  state.settings.routineEnabled = event.target.checked;
  saveState();
});

document.querySelector("#saveNoteBtn").addEventListener("click", () => {
  currentDay().initiative = document
    .querySelector("#initiativeNote")
    .value.trim();
  saveState();
  renderJournal();
  const feedback = document.querySelector("#noteSaved");
  feedback.classList.remove("hidden");
  setTimeout(() => feedback.classList.add("hidden"), 1600);
});

document.querySelector("#saveReviewBtn").addEventListener("click", () => {
  state.reviews[reviewKey()] = {
    proud: document.querySelector("#proudInput").value.trim(),
    obstacle: document.querySelector("#obstacleInput").value.trim(),
    priority: document.querySelector("#priorityInput").value.trim(),
  };
  saveState();
  renderJournal();
  const feedback = document.querySelector("#reviewSaved");
  feedback.classList.remove("hidden");
  setTimeout(() => feedback.classList.add("hidden"), 1600);
});

document.querySelectorAll(".journal-filter-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    const alreadyActive = btn.classList.contains("active");

    if (alreadyActive) {
      journalCollapsed = !journalCollapsed;
    } else {
      document
        .querySelectorAll(".journal-filter-btn")
        .forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      journalPeriod = btn.dataset.period;
      journalCollapsed = false;
      viewedDayKey = null;
      viewedWeekKey = null;
    }

    renderJournal();
  });
});

document
  .querySelector("#editQuestsBtn")
  .addEventListener("click", openQuestEditor);
document
  .querySelector("#addCategoryBtn")
  .addEventListener("click", () => addCategoryEditorGroup());

document.querySelector("#saveQuestsBtn").addEventListener("click", (event) => {
  event.preventDefault();
  const groups = [...document.querySelectorAll(".category-editor-group")];

  const categories = groups
    .map((group) => ({
      id: group.dataset.id,
      name: group.querySelector(".category-name-input").value.trim(),
      description: group
        .querySelector(".category-description-input")
        .value.trim(),
    }))
    .filter((c) => c.name);

  if (!categories.length) {
    alert("Il faut conserver au moins une catégorie.");
    return;
  }

  const quests = [];
  groups.forEach((group) => {
    const categoryId = group.dataset.id;
    if (!categories.some((c) => c.id === categoryId)) return;
    group.querySelectorAll(".editor-row").forEach((row) => {
      const title = row.querySelector(".quest-title-input").value.trim();
      if (!title) return;
      const description = row
        .querySelector(".quest-description-input")
        .value.trim();
      const bonusLabel = row
        .querySelector(".quest-bonus-label-input")
        .value.trim();
      const bonusXp =
        Number(row.querySelector(".quest-bonus-xp-input").value) || 0;
      quests.push({
        id: row.dataset.id,
        title,
        xp: Math.max(
          1,
          Number(row.querySelector(".quest-xp-input").value) || 10,
        ),
        categoryId,
        ...(description ? { description } : {}),
        ...(bonusLabel ? { bonusLabel, bonusXp: Math.max(0, bonusXp) } : {}),
      });
    });
  });

  if (!quests.length) {
    alert("Il faut conserver au moins une quête.");
    return;
  }

  state.categories = categories;
  state.quests = quests;
  Object.values(state.days).forEach((day) => {
    day.completed = (day.completed || []).filter((id) =>
      state.quests.some((q) => q.id === id),
    );
  });
  saveState();
  document.querySelector("#questDialog").close();
  render();
});

document.querySelector("#createNewPageBtn").addEventListener("click", () => {
  const name = document.querySelector("#newPageNameInput").value.trim();
  if (!name) return;
  const type = document.querySelector("#newPageTypeInput").value;
  const page = { id: crypto.randomUUID(), name, type };
  if (type === "checklist") page.items = [];
  if (type === "text") page.content = "";
  if (type === "list") page.items = [];
  if (type === "table")
    page.rows = [
      [
        { text: "", bold: false, italic: false, color: "", textColor: "" },
        { text: "", bold: false, italic: false, color: "", textColor: "" },
      ],
      [
        { text: "", bold: false, italic: false, color: "", textColor: "" },
        { text: "", bold: false, italic: false, color: "", textColor: "" },
      ],
    ];
  state.toolbox.push(page);
  activeToolboxPageId = page.id;
  saveState();
  renderToolbox();
});

document.querySelector("#exportBtn").addEventListener("click", () => {
  const blob = new Blob([JSON.stringify(state, null, 2)], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `quete-du-quotidien-${dateKey()}.json`;
  a.click();
  URL.revokeObjectURL(url);
});

document.querySelector("#importBtn").addEventListener("click", () => {
  document.querySelector("#importFileInput").click();
});

document
  .querySelector("#importFileInput")
  .addEventListener("change", (event) => {
    const file = event.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      let imported;
      try {
        imported = JSON.parse(reader.result);
      } catch {
        alert("Ce fichier n'est pas un JSON valide.");
        event.target.value = "";
        return;
      }

      const isValid =
        imported &&
        typeof imported === "object" &&
        Array.isArray(imported.categories) &&
        Array.isArray(imported.quests) &&
        typeof imported.days === "object";

      if (!isValid) {
        alert(
          "Ce fichier ne semble pas être un export valide de Daily Turtle.",
        );
        event.target.value = "";
        return;
      }

      if (
        !confirm(
          "Importer ces données remplacera toutes tes données actuelles. Continuer ?",
        )
      ) {
        event.target.value = "";
        return;
      }

      state = normalizeState(imported);
      saveState();
      render();
      event.target.value = "";
    };
    reader.readAsText(file);
  });

document.querySelector("#resetBtn").addEventListener("click", () => {
  if (!confirm("Supprimer toutes les données et repartir de zéro ?")) return;
  state = structuredClone(defaultState);
  saveState();
  render();
});

document.querySelector("#contactForm").addEventListener("submit", (event) => {
  event.preventDefault();
  const name = document.querySelector("#contactNameInput").value.trim();
  const message = document.querySelector("#contactMessageInput").value.trim();
  if (!message) return;

  const subject = name
    ? `Contact Daily Turtle — ${name}`
    : "Contact Daily Turtle";
  const body = name ? `${message}\n\n— ${name}` : message;
  const mailtoUrl = `mailto:dailyturtle.contact@gmail.com?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  window.location.href = mailtoUrl;
  event.target.reset();
});

window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  deferredInstallPrompt = event;
  document.querySelector("#installBtn").classList.remove("hidden");
});

document.querySelector("#installBtn").addEventListener("click", async () => {
  if (!deferredInstallPrompt) return;
  deferredInstallPrompt.prompt();
  await deferredInstallPrompt.userChoice;
  deferredInstallPrompt = null;
  document.querySelector("#installBtn").classList.add("hidden");
});

document.querySelector("#pastJournalBtn").addEventListener("click", () => {
  calendarMonth = new Date();
  renderPastJournalCalendar();
  document.querySelector("#pastJournalDialog").showModal();
});

document.querySelector("#closePastJournalBtn").addEventListener("click", () => {
  document.querySelector("#pastJournalDialog").close();
});

document.querySelector("#prevMonthBtn").addEventListener("click", () => {
  calendarMonth.setUTCMonth(calendarMonth.getUTCMonth() - 1);
  renderPastJournalCalendar();
});

document.querySelector("#nextMonthBtn").addEventListener("click", () => {
  calendarMonth.setUTCMonth(calendarMonth.getUTCMonth() + 1);
  renderPastJournalCalendar();
});

document
  .querySelector("#pastJournalCalendar")
  .addEventListener("click", (event) => {
    const dayBtn = event.target.closest(".calendar-day");
    if (dayBtn && !dayBtn.disabled) {
      viewedDayKey = dayBtn.dataset.dayKey;
      viewedWeekKey = null;
      journalPeriod = "today";
      journalCollapsed = false;
      document
        .querySelectorAll(".journal-filter-btn")
        .forEach((b) =>
          b.classList.toggle("active", b.dataset.period === "today"),
        );
      document.querySelector("#pastJournalDialog").close();
      renderJournal();
      return;
    }

    const weekBtn = event.target.closest(".calendar-week");
    if (weekBtn && !weekBtn.disabled) {
      viewedWeekKey = weekBtn.dataset.weekKey;
      viewedDayKey = null;
      journalPeriod = "week";
      journalCollapsed = false;
      document
        .querySelectorAll(".journal-filter-btn")
        .forEach((b) =>
          b.classList.toggle("active", b.dataset.period === "week"),
        );
      document.querySelector("#pastJournalDialog").close();
      renderJournal();
    }
  });

document.querySelector("#journalList").addEventListener("click", (event) => {
  const backBtn = event.target.closest(".journal-back-btn");
  if (!backBtn) return;
  if (backBtn.dataset.back === "today") viewedDayKey = null;
  if (backBtn.dataset.back === "week") viewedWeekKey = null;
  renderJournal();
});

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("sw.js").catch(console.error);
  });
}

render();

function numberButtons() {
  document.querySelectorAll("button").forEach((btn, index) => {
    btn.dataset.btnVariant = index % 10;
  });
}

numberButtons();
new MutationObserver(numberButtons).observe(document.body, {
  childList: true,
  subtree: true,
});

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") {
    render();
  }
});
