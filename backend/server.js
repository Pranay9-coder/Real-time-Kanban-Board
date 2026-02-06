const express = require("express");
const http = require("http");
const { Server } = require("socket.io");

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: "*" } });

const VALID_STATUSES = new Set(["todo", "in-progress", "done"]);

const tasks = [];

const createId = () => `${Date.now()}-${Math.random().toString(16).slice(2)}`;

const normalizeTask = (task) => {
  const status = VALID_STATUSES.has(task.status) ? task.status : "todo";

  return {
    id: task.id || createId(),
    title: String(task.title || "").trim(),
    description: String(task.description || "").trim(),
    status,
    priority: task.priority || "Medium",
    category: task.category || "Feature",
    attachments: Array.isArray(task.attachments) ? task.attachments : [],
    createdAt: task.createdAt || new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
};

const upsertTask = (task) => {
  const index = tasks.findIndex((item) => item.id === task.id);
  if (index === -1) {
    tasks.push(task);
    return task;
  }

  tasks[index] = { ...tasks[index], ...task, updatedAt: new Date().toISOString() };
  return tasks[index];
};

const removeTask = (id) => {
  const index = tasks.findIndex((task) => task.id === id);
  if (index === -1) {
    return null;
  }

  const [removed] = tasks.splice(index, 1);
  return removed;
};

io.on("connection", (socket) => {
  console.log("A user connected");

  socket.emit("sync:tasks", tasks);

  socket.on("sync:tasks", () => {
    socket.emit("sync:tasks", tasks);
  });

  socket.on("task:create", (payload) => {
    if (!payload || !payload.task) {
      socket.emit("task:error", { message: "Invalid task payload." });
      return;
    }

    const task = normalizeTask(payload.task);
    const created = upsertTask(task);
    io.emit("task:create", created);
  });

  socket.on("task:update", (payload) => {
    if (!payload || !payload.id || !payload.updates) {
      socket.emit("task:error", { message: "Invalid update payload." });
      return;
    }

    const existing = tasks.find((task) => task.id === payload.id);
    if (!existing) {
      socket.emit("task:error", { message: "Task not found." });
      return;
    }

    const next = normalizeTask({ ...existing, ...payload.updates, id: existing.id });
    const updated = upsertTask(next);
    io.emit("task:update", updated);
  });

  socket.on("task:move", (payload) => {
    if (!payload || !payload.id || !payload.status) {
      socket.emit("task:error", { message: "Invalid move payload." });
      return;
    }

    if (!VALID_STATUSES.has(payload.status)) {
      socket.emit("task:error", { message: "Invalid task status." });
      return;
    }

    const existing = tasks.find((task) => task.id === payload.id);
    if (!existing) {
      socket.emit("task:error", { message: "Task not found." });
      return;
    }

    const updated = upsertTask({ ...existing, status: payload.status });
    io.emit("task:move", updated);
  });

  socket.on("task:delete", (payload) => {
    if (!payload || !payload.id) {
      socket.emit("task:error", { message: "Invalid delete payload." });
      return;
    }

    const removed = removeTask(payload.id);
    if (!removed) {
      socket.emit("task:error", { message: "Task not found." });
      return;
    }

    io.emit("task:delete", { id: removed.id });
  });

  socket.on("disconnect", () => {
    console.log("User disconnected");
  });
});

server.listen(5000, () => console.log("Server running on port 5000"));
