const STORAGE_KEY = "mindful-tasks";
const SYNC_DB = "mindful-tasks-sync";
const SYNC_STORE = "folder-handles";
const SYNC_FILE = "mindful-tasks-sync.json";
let syncDirectoryHandle = null;
let lanSyncEnabled = false;
let lanSyncTimer = null;
let lanEventSource = null;
const sampleTasks = [
  { id: "1", name: "Plan weekly priorities", comment: "Choose the three outcomes that matter most this week.", completed: false, today: true, createdAt: Date.now(), updatedAt: Date.now(), orderUpdatedAt: 0, position: 0 },
  { id: "2", name: "Review project notes", comment: "", completed: true, today: true, createdAt: Date.now() - 1000, updatedAt: Date.now() - 1000, orderUpdatedAt: 0, position: 1 },
  { id: "3", name: "Take a 20-minute walk", comment: "", completed: false, today: true, createdAt: Date.now() - 2000, updatedAt: Date.now() - 2000, orderUpdatedAt: 0, position: 2 },
  { id: "4", name: "Read for 30 minutes", comment: "", completed: false, today: false, createdAt: Date.now() - 3000, updatedAt: Date.now() - 3000, orderUpdatedAt: 0, position: 3 }
];

let tasks = loadTasks();
let activeFilter = "all";

const elements = {
  form: document.querySelector("#taskForm"),
  input: document.querySelector("#taskInput"),
  list: document.querySelector("#taskList"),
  allCount: document.querySelector("#allCount"),
  todayCount: document.querySelector("#todayCount"),
  progressText: document.querySelector("#progressText"),
  progressBar: document.querySelector("#progressBar"),
  progressPercent: document.querySelector("#progressPercent"),
  taskSummary: document.querySelector("#taskSummary"),
  listHeading: document.querySelector("#listHeading"),
  viewTitle: document.querySelector("#viewTitle"),
  todayLabel: document.querySelector("#todayLabel"),
  themeButton: document.querySelector("#themeButton"),
  themeLabel: document.querySelector("#themeLabel"),
  exportButton: document.querySelector("#exportButton"),
  importButton: document.querySelector("#importButton"),
  importInput: document.querySelector("#importInput"),
  syncButton: document.querySelector("#syncButton"),
  syncButtonLabel: document.querySelector("#syncButtonLabel"),
  refreshSyncButton: document.querySelector("#refreshSyncButton"),
  syncStatus: document.querySelector("#syncStatus"),
  toast: document.querySelector("#toast")
};

if (!("showDirectoryPicker" in window)) {
  elements.syncButtonLabel.textContent = "Share sync file";
  elements.refreshSyncButton.disabled = true;
  elements.syncStatus.textContent = "iOS: use Share and Import";
}

function loadTasks() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (!saved) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(sampleTasks));
      return sampleTasks.map((task) => ({ ...task }));
    }
    const parsed = JSON.parse(saved);
    return Array.isArray(parsed)
      ? parsed.map((task, index) => ({
          ...task,
          comment: typeof task.comment === "string" ? task.comment : "",
          updatedAt: Number(task.updatedAt) || Number(task.createdAt) || Date.now(),
          orderUpdatedAt: Number(task.orderUpdatedAt) || 0,
          position: Number.isInteger(task.position) ? task.position : index
        }))
      : sampleTasks;
  } catch {
    return sampleTasks;
  }
}

function saveTasks() {
  tasks.forEach((task, index) => {
    task.position = index;
  });
  localStorage.setItem(STORAGE_KEY, JSON.stringify(tasks));
  queueLanSync();
}

function formatDate(date) {
  return new Intl.DateTimeFormat("en", { month: "short", day: "numeric" }).format(date);
}

function getFilteredTasks() {
  tasks.sort((a, b) => {
    const aPosition = Number.isInteger(a.position) ? a.position : Number.MAX_SAFE_INTEGER;
    const bPosition = Number.isInteger(b.position) ? b.position : Number.MAX_SAFE_INTEGER;
    return aPosition - bPosition;
  });
  if (activeFilter === "today") return tasks.filter((task) => task.today);
  if (activeFilter === "completed") return tasks.filter((task) => task.completed);
  return tasks;
}

function render() {
  const filtered = getFilteredTasks();
  const todayTasks = tasks.filter((task) => task.today);
  const completedToday = todayTasks.filter((task) => task.completed).length;
  const progress = todayTasks.length ? Math.round((completedToday / todayTasks.length) * 100) : 0;

  elements.allCount.textContent = tasks.filter((task) => !task.completed).length;
  elements.todayCount.textContent = todayTasks.filter((task) => !task.completed).length;
  elements.progressText.textContent = `${completedToday} of ${todayTasks.length} completed`;
  elements.progressBar.style.width = `${progress}%`;
  elements.progressPercent.textContent = `${progress}%`;
  elements.taskSummary.textContent = `${filtered.length} ${filtered.length === 1 ? "task" : "tasks"}`;

  if (!filtered.length) {
    elements.list.innerHTML = `
      <div class="empty-state">
        <div><span>✓</span>${activeFilter === "completed" ? "No completed tasks yet" : "Nothing here. Enjoy the quiet."}</div>
      </div>`;
    return;
  }

  elements.list.innerHTML = filtered.map((task) => `
    <article class="task-item ${task.completed ? "completed" : ""}" data-id="${task.id}" draggable="true">
      <button class="drag-button" type="button" aria-label="Drag to reorder ${escapeHtml(task.name)}" title="Drag to reorder">
        <svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="5" cy="4" r="1" /><circle cx="11" cy="4" r="1" /><circle cx="5" cy="8" r="1" /><circle cx="11" cy="8" r="1" /><circle cx="5" cy="12" r="1" /><circle cx="11" cy="12" r="1" /></svg>
      </button>
      <button class="check-button" type="button" aria-label="${task.completed ? "Mark incomplete" : "Mark complete"}">
        <svg viewBox="0 0 16 16" aria-hidden="true"><path d="m3.5 8 3 3 6-6" /></svg>
      </button>
      <div class="task-main">
        <span class="task-name">${escapeHtml(task.name)}</span>
        <button class="comment-button ${task.comment ? "has-comment" : ""}" type="button">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5h14v10H9l-4 4V5Z" /></svg>
          <span>${task.comment ? escapeHtml(task.comment) : "Add a comment"}</span>
        </button>
        <div class="comment-editor" aria-label="Task comment">
          <textarea maxlength="500" rows="3" placeholder="Write a note for this task...">${escapeHtml(task.comment || "")}</textarea>
          <div class="comment-actions">
            <button class="comment-cancel" type="button">Cancel</button>
            <button class="comment-save" type="button">Save comment</button>
          </div>
        </div>
      </div>
      <div class="task-meta">
        <span>${task.today ? "Today" : formatDate(task.createdAt)}</span>
        <div class="move-actions" aria-label="Reorder task">
          <button class="move-button move-up" type="button" aria-label="Move ${escapeHtml(task.name)} up" title="Move up">▲</button>
          <button class="move-button move-down" type="button" aria-label="Move ${escapeHtml(task.name)} down" title="Move down">▼</button>
        </div>
        <button class="delete-button" type="button" aria-label="Delete task">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M8 10v7M12 10v7M16 10v7M6 7l1 13h10l1-13" /></svg>
        </button>
      </div>
    </article>
  `).join("");
}

function escapeHtml(value) {
  const span = document.createElement("span");
  span.textContent = value;
  return span.innerHTML;
}

let draggedTaskId = null;

function resequenceTask(sourceId, targetId, placeAfter = false) {
  if (sourceId === targetId) return;

  const sourceIndex = tasks.findIndex((task) => task.id === sourceId);
  if (sourceIndex < 0) return;

  const [sourceTask] = tasks.splice(sourceIndex, 1);
  let targetIndex = tasks.findIndex((task) => task.id === targetId);
  if (targetIndex < 0) {
    tasks.push(sourceTask);
  } else {
    if (placeAfter) targetIndex += 1;
    tasks.splice(targetIndex, 0, sourceTask);
  }

  const reorderedAt = Date.now();
  tasks.forEach((task, index) => {
    task.position = index;
    task.orderUpdatedAt = reorderedAt;
  });
  localStorage.setItem("mindful-task-order-updated", String(reorderedAt));
  sourceTask.updatedAt = reorderedAt;
  saveTasks();
  render();
  showToast("Task order updated");
}

function moveVisibleTask(taskId, direction) {
  const visibleTasks = getFilteredTasks();
  const visibleIndex = visibleTasks.findIndex((task) => task.id === taskId);
  const target = visibleTasks[visibleIndex + direction];
  if (!target) return;

  resequenceTask(taskId, target.id, direction > 0);
}

function openSyncDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(SYNC_DB, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(SYNC_STORE)) {
        request.result.createObjectStore(SYNC_STORE);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function saveSyncHandle(handle) {
  const db = await openSyncDatabase();
  await new Promise((resolve, reject) => {
    const transaction = db.transaction(SYNC_STORE, "readwrite");
    transaction.objectStore(SYNC_STORE).put(handle, "directory");
    transaction.oncomplete = resolve;
    transaction.onerror = () => reject(transaction.error);
  });
  db.close();
}

async function loadSyncHandle() {
  const db = await openSyncDatabase();
  const handle = await new Promise((resolve, reject) => {
    const request = db.transaction(SYNC_STORE, "readonly").objectStore(SYNC_STORE).get("directory");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  db.close();
  return handle;
}

function setSyncStatus(message) {
  elements.syncStatus.textContent = message;
}

async function ensureSyncPermission(handle) {
  if (!handle) return false;
  if (await handle.queryPermission({ mode: "readwrite" }) === "granted") return true;
  return (await handle.requestPermission({ mode: "readwrite" })) === "granted";
}

function getSyncEnvelope() {
  return {
    version: 1,
    updatedAt: Date.now(),
    tasks,
    taskOrder: tasks.map((task) => task.id),
    orderUpdatedAt: Number(localStorage.getItem("mindful-task-order-updated") || 0),
    tombstones: JSON.parse(localStorage.getItem("mindful-tasks-tombstones") || "{}"),
    theme: localStorage.getItem("mindful-theme") || "light"
  };
}

async function writeFolderSync() {
  if (!syncDirectoryHandle) return;
  try {
    if (!await ensureSyncPermission(syncDirectoryHandle)) {
      setSyncStatus("Folder permission needed");
      return;
    }
    const fileHandle = await syncDirectoryHandle.getFileHandle(SYNC_FILE, { create: true });
    const writable = await fileHandle.createWritable();
    await writable.write(JSON.stringify(getSyncEnvelope(), null, 2));
    await writable.close();
    setSyncStatus("Synced to folder");
  } catch (error) {
    setSyncStatus(error.name === "NotAllowedError" ? "Folder permission needed" : "Sync write failed");
  }
}

function mergeTaskState(remote) {
  if (!remote || !Array.isArray(remote.tasks)) return false;

  const localTombstones = JSON.parse(localStorage.getItem("mindful-tasks-tombstones") || "{}");
  const remoteTombstones = remote.tombstones && typeof remote.tombstones === "object" ? remote.tombstones : {};
  const tombstones = { ...localTombstones };

  for (const [id, timestamp] of Object.entries(remoteTombstones)) {
    if (Number(timestamp) > Number(tombstones[id] || 0)) tombstones[id] = Number(timestamp);
  }

  const byId = new Map(tasks.map((task) => [task.id, task]));
  for (const remoteTask of remote.tasks) {
    if (!remoteTask || typeof remoteTask.id !== "string" || typeof remoteTask.name !== "string") continue;
    const remoteUpdated = Number(remoteTask.updatedAt) || Number(remoteTask.createdAt) || 0;
    const remoteOrderUpdated = Number(remoteTask.orderUpdatedAt) || 0;
    const remotePosition = Number.isInteger(remoteTask.position) ? remoteTask.position : 0;
    const localTask = byId.get(remoteTask.id);
    const localUpdated = localTask ? Number(localTask.updatedAt) || Number(localTask.createdAt) || 0 : 0;
    const localOrderUpdated = localTask ? Number(localTask.orderUpdatedAt) || 0 : 0;
    const localPosition = localTask && Number.isInteger(localTask.position) ? localTask.position : 0;

    if (remoteUpdated > localUpdated) {
      byId.set(remoteTask.id, {
        id: remoteTask.id,
        name: remoteTask.name,
        comment: typeof remoteTask.comment === "string" ? remoteTask.comment : "",
        completed: Boolean(remoteTask.completed),
        today: Boolean(remoteTask.today),
        createdAt: Number(remoteTask.createdAt) || remoteUpdated,
        updatedAt: remoteUpdated,
        orderUpdatedAt: remoteOrderUpdated >= localOrderUpdated ? remoteOrderUpdated : localOrderUpdated,
        position: remoteOrderUpdated >= localOrderUpdated ? remotePosition : localPosition
      });
    } else if (localTask && remoteOrderUpdated > localOrderUpdated) {
      localTask.orderUpdatedAt = remoteOrderUpdated;
      localTask.position = remotePosition;
    } else if (!localTask) {
      byId.set(remoteTask.id, {
        id: remoteTask.id,
        name: remoteTask.name,
        comment: typeof remoteTask.comment === "string" ? remoteTask.comment : "",
        completed: Boolean(remoteTask.completed),
        today: Boolean(remoteTask.today),
        createdAt: Number(remoteTask.createdAt) || remoteUpdated,
        updatedAt: remoteUpdated,
        orderUpdatedAt: remoteOrderUpdated,
        position: remotePosition
      });
    }
  }

  tasks = [...byId.values()].filter((task) => {
    const tombstone = Number(tombstones[task.id] || 0);
    const taskUpdated = Number(task.updatedAt) || Number(task.createdAt) || 0;
    return taskUpdated > tombstone;
  });

  const localOrderUpdated = Number(localStorage.getItem("mindful-task-order-updated") || 0);
  const remoteOrderUpdated = Number(remote.orderUpdatedAt) || 0;
  const remoteOrder = Array.isArray(remote.taskOrder) ? remote.taskOrder : [];

  if (remoteOrder.length && remoteOrderUpdated >= localOrderUpdated) {
    const byTaskId = new Map(tasks.map((task) => [task.id, task]));
    const ordered = [];

    for (const id of remoteOrder) {
      const task = byTaskId.get(id);
      if (task) {
        ordered.push(task);
        byTaskId.delete(id);
      }
    }

    for (const task of byId.values()) {
      if (byTaskId.has(task.id)) ordered.push(task);
    }

    tasks = ordered;
    localStorage.setItem("mindful-task-order-updated", String(remoteOrderUpdated));
  } else {
    tasks.sort((a, b) => {
      const aPosition = Number.isInteger(a.position) ? a.position : Number.MAX_SAFE_INTEGER;
      const bPosition = Number.isInteger(b.position) ? b.position : Number.MAX_SAFE_INTEGER;
      return aPosition - bPosition;
    });
  }

  tasks.forEach((task, index) => {
    task.position = index;
    task.orderUpdatedAt = Number(localStorage.getItem("mindful-task-order-updated") || 0);
  });

  localStorage.setItem("mindful-tasks-tombstones", JSON.stringify(tombstones));
  localStorage.setItem(STORAGE_KEY, JSON.stringify(tasks));
  render();
  return true;
}

async function readFolderSync() {
  if (!syncDirectoryHandle) return;
  try {
    if (!await ensureSyncPermission(syncDirectoryHandle)) {
      setSyncStatus("Folder permission needed");
      return;
    }
    const fileHandle = await syncDirectoryHandle.getFileHandle(SYNC_FILE).catch(() => null);
    if (!fileHandle) {
      await writeFolderSync();
      setSyncStatus("Created sync file");
      return;
    }
    const file = await fileHandle.getFile();
    const remote = JSON.parse(await file.text());
    if (mergeTaskState(remote)) setSyncStatus("Synced from folder");

    if (remote.theme === "dark" || remote.theme === "light") {
      localStorage.setItem("mindful-theme", remote.theme);
      document.body.classList.toggle("dark", remote.theme === "dark");
      elements.themeLabel.textContent = remote.theme === "dark" ? "Dark mode" : "Light mode";
    }
  } catch (error) {
    setSyncStatus(error.name === "NotFoundError" ? "Sync file not found" : "Sync read failed");
  }
}

async function refreshAndConsolidateSync() {
  if (lanSyncEnabled) {
    await syncNowOverLan();
    return;
  }
  if (!syncDirectoryHandle) {
    setSyncStatus("Choose a sync folder first");
    showToast("Choose a sync folder first");
    return;
  }

  elements.refreshSyncButton.disabled = true;
  setSyncStatus("Refreshing...");

  try {
    if (!await ensureSyncPermission(syncDirectoryHandle)) {
      setSyncStatus("Folder permission needed");
      showToast("Folder permission needed");
      return;
    }

    await readFolderSync();
    await writeFolderSync();
    setSyncStatus(`Consolidated ${tasks.length} ${tasks.length === 1 ? "task" : "tasks"}`);
    showToast("Sync consolidated");
  } catch {
    setSyncStatus("Consolidation failed");
    showToast("Could not consolidate sync");
  } finally {
    elements.refreshSyncButton.disabled = false;
  }
}

function showToast(message) {
  elements.toast.textContent = message;
  elements.toast.classList.add("show");
  window.clearTimeout(showToast.timer);
  showToast.timer = window.setTimeout(() => elements.toast.classList.remove("show"), 1800);
}

function createSyncBackup() {
  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    tasks,
    taskOrder: tasks.map((task) => task.id),
    orderUpdatedAt: Number(localStorage.getItem("mindful-task-order-updated") || 0),
    tombstones: JSON.parse(localStorage.getItem("mindful-tasks-tombstones") || "{}"),
    theme: localStorage.getItem("mindful-theme") || "light"
  };
}

async function pullLanSync() {
  try {
    const response = await fetch("/api/tasks", { cache: "no-store" });
    if (!response.ok) return false;
    const remote = await response.json();
    mergeTaskState(remote);
    setSyncStatus("LAN sync connected");
    return true;
  } catch {
    lanSyncEnabled = false;
    setSyncStatus("LAN sync unavailable");
    return false;
  }
}

async function pushLanSync() {
  if (!lanSyncEnabled) return false;
  try {
    const response = await fetch("/api/tasks", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(createSyncBackup())
    });
    if (!response.ok) throw new Error("Sync push failed");
    setSyncStatus("LAN sync connected");
    return true;
  } catch {
    lanSyncEnabled = false;
    setSyncStatus("LAN sync disconnected");
    return false;
  }
}

function queueLanSync() {
  if (!lanSyncEnabled) return;
  window.clearTimeout(lanSyncTimer);
  lanSyncTimer = window.setTimeout(pushLanSync, 300);
}

async function syncNowOverLan() {
  elements.refreshSyncButton.disabled = true;
  setSyncStatus("Refreshing LAN sync...");
  await pushLanSync();
  await pullLanSync();
  elements.refreshSyncButton.disabled = false;
  showToast("LAN sync refreshed");
}

function connectLanSync() {
  lanEventSource = new EventSource("/api/events");
  lanEventSource.onopen = () => {
    lanSyncEnabled = true;
    elements.syncButtonLabel.textContent = "LAN sync";
    elements.refreshSyncButton.disabled = false;
    setSyncStatus("LAN sync connected");
  };
  lanEventSource.onmessage = (event) => {
    try {
      mergeTaskState(JSON.parse(event.data));
      setSyncStatus("LAN sync updated");
    } catch {
      setSyncStatus("LAN sync update failed");
    }
  };
  lanEventSource.onerror = () => {
    lanSyncEnabled = false;
    setSyncStatus("LAN sync disconnected");
  };
}

async function shareSyncBackup() {
  const backup = createSyncBackup();
  const content = JSON.stringify(backup, null, 2);
  const fileName = `mindful-tasks-${new Date().toISOString().slice(0, 10)}.json`;

  if (navigator.share) {
    try {
      const file = new File([content], fileName, { type: "application/json" });
      if (!navigator.canShare || navigator.canShare({ files: [file] })) {
        await navigator.share({
          title: "Mindful Tasks sync file",
          files: [file]
        });
        setSyncStatus("Sync file shared");
        return;
      }
    } catch (error) {
      if (error.name === "AbortError") return;
    }
  }

  const blob = new Blob([content], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  setSyncStatus("Sync file downloaded");
  showToast("Sync file exported");
}

elements.form.addEventListener("submit", (event) => {
  event.preventDefault();
  const name = elements.input.value.trim();
  if (!name) {
    elements.input.focus();
    return;
  }

  tasks.unshift({
    id: crypto.randomUUID ? crypto.randomUUID() : String(Date.now()),
    name,
    comment: "",
    completed: false,
    today: true,
    createdAt: Date.now(),
    updatedAt: Date.now()
  });
  elements.input.value = "";
  saveTasks();
  render();
  showToast("Task added");
});

elements.list.addEventListener("click", (event) => {
  const item = event.target.closest(".task-item");
  if (!item) return;
  const task = tasks.find((candidate) => candidate.id === item.dataset.id);
  if (!task) return;

  if (event.target.closest(".comment-button")) {
    item.classList.add("editing-comment");
    const textarea = item.querySelector(".comment-editor textarea");
    textarea.focus();
    textarea.setSelectionRange(textarea.value.length, textarea.value.length);
  }

  if (event.target.closest(".comment-cancel")) {
    item.classList.remove("editing-comment");
  }

  if (event.target.closest(".comment-save")) {
    const comment = item.querySelector(".comment-editor textarea").value.trim();
    task.comment = comment;
    task.updatedAt = Date.now();
    saveTasks();
    render();
    showToast(comment ? "Comment updated" : "Comment removed");
  }

  if (event.target.closest(".check-button")) {
    task.completed = !task.completed;
    task.updatedAt = Date.now();
    saveTasks();
    render();
    showToast(task.completed ? "Task completed" : "Task reopened");
  }

  if (event.target.closest(".delete-button")) {
    const tombstones = JSON.parse(localStorage.getItem("mindful-tasks-tombstones") || "{}");
    tombstones[task.id] = Date.now();
    localStorage.setItem("mindful-tasks-tombstones", JSON.stringify(tombstones));
    tasks = tasks.filter((candidate) => candidate.id !== task.id);
    saveTasks();
    render();
    showToast("Task deleted");
  }

  if (event.target.closest(".move-up")) {
    moveVisibleTask(task.id, -1);
  }

  if (event.target.closest(".move-down")) {
    moveVisibleTask(task.id, 1);
  }
});

elements.list.addEventListener("keydown", (event) => {
  if (event.target.matches(".comment-editor textarea") && (event.ctrlKey || event.metaKey) && event.key === "Enter") {
    const item = event.target.closest(".task-item");
    item?.querySelector(".comment-save")?.click();
  }
});

elements.list.addEventListener("dragstart", (event) => {
  const item = event.target.closest(".task-item");
  if (!item) return;
  draggedTaskId = item.dataset.id;
  item.classList.add("dragging");
  event.dataTransfer.effectAllowed = "move";
  event.dataTransfer.setData("text/plain", draggedTaskId);
});

elements.list.addEventListener("dragover", (event) => {
  const target = event.target.closest(".task-item");
  if (!target || target.dataset.id === draggedTaskId) return;
  event.preventDefault();
  document.querySelectorAll(".task-item.drop-before, .task-item.drop-after").forEach((item) => {
    item.classList.remove("drop-before", "drop-after");
  });
  const rect = target.getBoundingClientRect();
  target.classList.add(event.clientY < rect.top + rect.height / 2 ? "drop-before" : "drop-after");
});

elements.list.addEventListener("drop", (event) => {
  const target = event.target.closest(".task-item");
  if (!target || !draggedTaskId) return;
  event.preventDefault();
  const rect = target.getBoundingClientRect();
  const placeAfter = event.clientY >= rect.top + rect.height / 2;
  resequenceTask(draggedTaskId, target.dataset.id, placeAfter);
});

elements.list.addEventListener("dragend", () => {
  draggedTaskId = null;
  document.querySelectorAll(".task-item.dragging, .task-item.drop-before, .task-item.drop-after").forEach((item) => {
    item.classList.remove("dragging", "drop-before", "drop-after");
  });
});

document.querySelectorAll(".nav-item").forEach((button) => {
  button.addEventListener("click", () => {
    document.querySelectorAll(".nav-item").forEach((item) => item.classList.remove("active"));
    button.classList.add("active");
    activeFilter = button.dataset.filter;

    const titles = {
      all: ["My Tasks", "To do"],
      today: ["Today", "Today’s tasks"],
      completed: ["Completed", "Finished tasks"]
    };
    elements.viewTitle.textContent = titles[activeFilter][0];
    elements.listHeading.textContent = titles[activeFilter][1];
    render();
  });
});

elements.themeButton.addEventListener("click", () => {
  document.body.classList.toggle("dark");
  const dark = document.body.classList.contains("dark");
  elements.themeLabel.textContent = dark ? "Dark mode" : "Light mode";
  localStorage.setItem("mindful-theme", dark ? "dark" : "light");
});

elements.exportButton.addEventListener("click", () => {
  shareSyncBackup();
});

elements.importButton.addEventListener("click", () => {
  elements.importInput.click();
});

elements.importInput.addEventListener("change", async () => {
  const file = elements.importInput.files[0];
  if (!file) return;

  try {
    const backup = JSON.parse(await file.text());
    if (!Array.isArray(backup.tasks)) throw new Error("Invalid backup");

    tasks = backup.tasks.filter((task) =>
      task &&
      typeof task.id === "string" &&
      typeof task.name === "string"
    ).map((task, index) => ({
      id: task.id,
      name: task.name,
      comment: typeof task.comment === "string" ? task.comment : "",
      completed: Boolean(task.completed),
      today: Boolean(task.today),
      createdAt: Number(task.createdAt) || Date.now(),
      updatedAt: Number(task.updatedAt) || Number(task.createdAt) || Date.now(),
      orderUpdatedAt: Number(task.orderUpdatedAt) || 0,
      position: Number.isInteger(task.position) ? task.position : index
    }));

    if (Array.isArray(backup.taskOrder) && backup.taskOrder.length) {
      const byId = new Map(tasks.map((task) => [task.id, task]));
      const ordered = [];
      for (const id of backup.taskOrder) {
        const task = byId.get(id);
        if (task) {
          ordered.push(task);
          byId.delete(id);
        }
      }
      tasks = [...ordered, ...byId.values()];
    }

    tasks.forEach((task, index) => {
      task.position = index;
    });

    const theme = backup.theme === "dark" ? "dark" : "light";
    localStorage.setItem("mindful-theme", theme);
    document.body.classList.toggle("dark", theme === "dark");
    elements.themeLabel.textContent = theme === "dark" ? "Dark mode" : "Light mode";
    localStorage.setItem(
      "mindful-tasks-tombstones",
      JSON.stringify(backup.tombstones && typeof backup.tombstones === "object" ? backup.tombstones : {})
    );
    localStorage.setItem(
      "mindful-task-order-updated",
      String(Number(backup.orderUpdatedAt) || Date.now())
    );
    saveTasks();
    render();
    showToast("Backup restored");
  } catch {
    showToast("Could not restore backup");
  } finally {
    elements.importInput.value = "";
  }
});

elements.syncButton.addEventListener("click", async () => {
  if (lanSyncEnabled) {
    await syncNowOverLan();
    return;
  }
  if (!("showDirectoryPicker" in window)) {
    await shareSyncBackup();
    setSyncStatus("Manual file sync");
    return;
  }

  try {
    syncDirectoryHandle = await window.showDirectoryPicker({ mode: "readwrite" });
    await saveSyncHandle(syncDirectoryHandle);
    elements.syncButtonLabel.textContent = "Change sync folder";
    elements.refreshSyncButton.disabled = false;
    setSyncStatus("Connecting...");
    await refreshAndConsolidateSync();
  } catch (error) {
    if (error.name !== "AbortError") setSyncStatus("Could not open folder");
  }
});

elements.refreshSyncButton.addEventListener("click", refreshAndConsolidateSync);

async function restoreFolderSync() {
  try {
    const handle = await loadSyncHandle();
    if (!handle) return;
    syncDirectoryHandle = handle;
    elements.syncButtonLabel.textContent = "Change sync folder";
    elements.refreshSyncButton.disabled = false;
    setSyncStatus("Sync folder selected");
  } catch {
    setSyncStatus("Folder sync unavailable");
  }
}

const today = new Date();
elements.todayLabel.textContent = new Intl.DateTimeFormat("en", {
  weekday: "long",
  month: "short",
  day: "numeric"
}).format(today).toUpperCase();

if (localStorage.getItem("mindful-theme") === "dark") {
  document.body.classList.add("dark");
  elements.themeLabel.textContent = "Dark mode";
}

render();
restoreFolderSync();

async function detectLanSync() {
  try {
    const response = await fetch("/api/tasks", { cache: "no-store" });
    if (!response.ok) return;
    lanSyncEnabled = true;
    elements.syncButtonLabel.textContent = "LAN sync";
    elements.refreshSyncButton.disabled = false;
    setSyncStatus("LAN sync connected");
    await pullLanSync();
    await pushLanSync();
    connectLanSync();
  } catch {
    lanSyncEnabled = false;
  }
}

detectLanSync();

window.addEventListener("storage", (event) => {
  if (event.key === STORAGE_KEY) {
    tasks = loadTasks();
    render();
  }

  if (event.key === "mindful-theme") {
    const dark = event.newValue === "dark";
    document.body.classList.toggle("dark", dark);
    elements.themeLabel.textContent = dark ? "Dark mode" : "Light mode";
  }
});
