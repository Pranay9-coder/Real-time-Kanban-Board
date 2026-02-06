import React, { useEffect, useMemo, useRef, useState } from "react";
import { io } from "socket.io-client";

const SOCKET_URL = "https://real-time-kanban-board-2az6.onrender.com";

const COLUMNS = [
    { id: "todo", title: "To Do" },
    { id: "in-progress", title: "In Progress" },
    { id: "done", title: "Done" },
];

const PRIORITIES = ["Low", "Medium", "High"];
const CATEGORIES = ["Bug", "Feature", "Enhancement"];

const isValidFile = (file) =>
    file.type.startsWith("image/") || file.type === "application/pdf";

const createId = () => `${Date.now()}-${Math.random().toString(16).slice(2)}`;

const normalizeTask = (task) => ({
    id: task.id || createId(),
    title: String(task.title || "").trim(),
    description: String(task.description || "").trim(),
    status: task.status || "todo",
    priority: task.priority || "Medium",
    category: task.category || "Feature",
    attachments: Array.isArray(task.attachments) ? task.attachments : [],
    createdAt: task.createdAt || new Date().toISOString(),
});

const upsertTask = (items, task) => {
    const index = items.findIndex((item) => item.id === task.id);
    if (index === -1) {
        return [...items, normalizeTask(task)];
    }

    const next = [...items];
    next[index] = { ...next[index], ...task };
    return next;
};

function KanbanBoard() {
    const socketRef = useRef(null);
    const objectUrlsRef = useRef(new Set());

    const [tasks, setTasks] = useState([]);
    const [isLoading, setIsLoading] = useState(true);
    const [error, setError] = useState("");
    const [fileError, setFileError] = useState("");
    const [editingTaskId, setEditingTaskId] = useState(null);
    const [editDraft, setEditDraft] = useState({ title: "", description: "" });
    const [form, setForm] = useState({
        title: "",
        description: "",
        priority: "Medium",
        category: "Feature",
        attachments: [],
    });

    useEffect(() => {
        const socket = io(SOCKET_URL, { transports: ["websocket"] });
        socketRef.current = socket;

        const handleSync = (serverTasks) => {
            const next = Array.isArray(serverTasks)
                ? serverTasks.map(normalizeTask)
                : [];
            setTasks(next);
            setIsLoading(false);
            setError("");
        };

        const handleUpsert = (task) => {
            if (!task || !task.id) {
                return;
            }
            setTasks((prev) => upsertTask(prev, task));
        };

        const handleDelete = (payload) => {
            if (!payload || !payload.id) {
                return;
            }
            setTasks((prev) => prev.filter((task) => task.id !== payload.id));
        };

        socket.on("connect", () => {
            setError("");
            socket.emit("sync:tasks");
        });

        socket.on("connect_error", () => {
            setError("Unable to connect to the WebSocket server.");
            setIsLoading(false);
        });

        socket.on("sync:tasks", handleSync);
        socket.on("task:create", handleUpsert);
        socket.on("task:update", handleUpsert);
        socket.on("task:move", handleUpsert);
        socket.on("task:delete", handleDelete);
        socket.on("task:error", (payload) => {
            setError(payload?.message || "Task update failed.");
        });

        return () => {
            socket.off("connect");
            socket.off("connect_error");
            socket.off("sync:tasks", handleSync);
            socket.off("task:create", handleUpsert);
            socket.off("task:update", handleUpsert);
            socket.off("task:move", handleUpsert);
            socket.off("task:delete", handleDelete);
            socket.off("task:error");
            socket.disconnect();

            objectUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
            objectUrlsRef.current.clear();
        };
    }, []);

    const tasksByStatus = useMemo(() => {
        const grouped = { "todo": [], "in-progress": [], "done": [] };
        tasks.forEach((task) => {
            if (grouped[task.status]) {
                grouped[task.status].push(task);
            }
        });
        return grouped;
    }, [tasks]);

    const totalCount = tasks.length;
    const doneCount = tasksByStatus.done.length;
    const completionPercent = totalCount
        ? Math.round((doneCount / totalCount) * 100)
        : 0;

    const handleCreateTask = (event) => {
        event.preventDefault();

        if (!form.title.trim()) {
            setError("Task title is required.");
            return;
        }

        const socket = socketRef.current;
        if (!socket) {
            setError("Socket connection is not ready.");
            return;
        }

        const task = normalizeTask({
            id: createId(),
            title: form.title,
            description: form.description,
            status: "todo",
            priority: form.priority,
            category: form.category,
            attachments: form.attachments,
        });

        socket.emit("task:create", { task });
        setForm({
            title: "",
            description: "",
            priority: "Medium",
            category: "Feature",
            attachments: [],
        });
        setFileError("");
    };

    const handleFileChange = (event) => {
        const files = Array.from(event.target.files || []);
        if (!files.length) {
            return;
        }

        const invalidFile = files.find((file) => !isValidFile(file));
        if (invalidFile) {
            setFileError("Only images and PDF files are supported.");
            return;
        }

        setFileError("");

        const attachments = files.map((file) => {
            const url = URL.createObjectURL(file);
            objectUrlsRef.current.add(url);
            return {
                name: file.name,
                type: file.type,
                url,
            };
        });

        setForm((prev) => ({ ...prev, attachments }));
    };

    const handleDeleteTask = (id) => {
        const socket = socketRef.current;
        if (!socket) {
            setError("Socket connection is not ready.");
            return;
        }

        socket.emit("task:delete", { id });
    };

    const handleMoveTask = (id, status) => {
        const socket = socketRef.current;
        if (!socket) {
            setError("Socket connection is not ready.");
            return;
        }

        socket.emit("task:move", { id, status });
    };

    const handleUpdateTask = (id, updates) => {
        const socket = socketRef.current;
        if (!socket) {
            setError("Socket connection is not ready.");
            return;
        }

        socket.emit("task:update", { id, updates });
    };

    const startEditing = (task) => {
        setEditingTaskId(task.id);
        setEditDraft({ title: task.title, description: task.description });
    };

    const cancelEditing = () => {
        setEditingTaskId(null);
        setEditDraft({ title: "", description: "" });
    };

    const saveEditing = (taskId) => {
        handleUpdateTask(taskId, {
            title: editDraft.title,
            description: editDraft.description,
        });
        cancelEditing();
    };

    return (
        <div className="kanban">
            <div className="kanban__header">
                <h2>Kanban Board</h2>
                <p className="kanban__hint">Drag cards to move them across columns.</p>
            </div>

            {isLoading ? <p className="kanban__loading">Syncing tasks...</p> : null}
            {error ? <p className="kanban__error">{error}</p> : null}

            <section aria-label="Create task" className="panel">
                <div className="panel__head">
                    <h3>Create Task</h3>
                    <span className="panel__meta">All updates sync instantly</span>
                </div>
                <form onSubmit={handleCreateTask} className="form-grid">
                    <div className="form-stack">
                        <label className="input-label" htmlFor="task-title">
                            Task title
                        </label>
                        <input
                            id="task-title"
                            type="text"
                            placeholder="Task title"
                            value={form.title}
                            onChange={(event) =>
                                setForm((prev) => ({ ...prev, title: event.target.value }))
                            }
                            aria-label="Task title"
                        />
                    </div>
                    <div className="form-stack">
                        <label className="input-label" htmlFor="task-description">
                            Task description
                        </label>
                        <textarea
                            id="task-description"
                            placeholder="Task description"
                            value={form.description}
                            onChange={(event) =>
                                setForm((prev) => ({ ...prev, description: event.target.value }))
                            }
                            rows={3}
                            aria-label="Task description"
                        />
                    </div>

                    <div className="form-row">
                        <label className="form-stack">
                            Priority
                            <select
                                value={form.priority}
                                onChange={(event) =>
                                    setForm((prev) => ({ ...prev, priority: event.target.value }))
                                }
                            >
                                {PRIORITIES.map((priority) => (
                                    <option key={priority} value={priority}>
                                        {priority}
                                    </option>
                                ))}
                            </select>
                        </label>

                        <label className="form-stack">
                            Category
                            <select
                                value={form.category}
                                onChange={(event) =>
                                    setForm((prev) => ({ ...prev, category: event.target.value }))
                                }
                            >
                                {CATEGORIES.map((category) => (
                                    <option key={category} value={category}>
                                        {category}
                                    </option>
                                ))}
                            </select>
                        </label>

                        <label className="form-stack">
                            Attachments
                            <input
                                type="file"
                                multiple
                                onChange={handleFileChange}
                                accept="image/*,application/pdf"
                            />
                        </label>
                    </div>

                    {fileError ? <p className="kanban__error">{fileError}</p> : null}

                    {form.attachments.length ? (
                        <div className="attachment-grid">
                            {form.attachments.map((file) => (
                                <div key={file.url} className="attachment-card">
                                    {file.type.startsWith("image/") ? (
                                        <img src={file.url} alt={file.name} />
                                    ) : (
                                        <span className="attachment-pill">PDF</span>
                                    )}
                                    <p>{file.name}</p>
                                </div>
                            ))}
                        </div>
                    ) : null}

                    <button type="submit" className="primary-button">
                        Add Task
                    </button>
                </form>
            </section>

            <section aria-label="Progress" className="panel">
                <div className="panel__head">
                    <h3>Progress</h3>
                    <span className="panel__meta">Live snapshot</span>
                </div>
                <div className="progress-grid">
                    {COLUMNS.map((column) => (
                        <div key={column.id} className="progress-card">
                            <strong>{column.title}</strong>
                            <p>{tasksByStatus[column.id].length}</p>
                        </div>
                    ))}
                </div>
                <p className="progress-text">
                    Completion: {completionPercent}% ({doneCount}/{totalCount})
                </p>
                <div aria-hidden="true" className="progress-track">
                    <div
                        className="progress-fill"
                        style={{ width: `${completionPercent}%` }}
                    />
                </div>
            </section>

            <section aria-label="Kanban columns" className="board-grid">
                {COLUMNS.map((column) => (
                    <div
                        key={column.id}
                        className="board-column"
                        onDragOver={(event) => event.preventDefault()}
                        onDrop={(event) => {
                            event.preventDefault();
                            const taskId = event.dataTransfer.getData("text/plain");
                            if (taskId) {
                                handleMoveTask(taskId, column.id);
                            }
                        }}
                    >
                        <div className="board-column__head">
                            <h3>{column.title}</h3>
                            <span>{tasksByStatus[column.id].length}</span>
                        </div>
                        {tasksByStatus[column.id].length === 0 ? (
                            <p className="board-empty">No tasks yet.</p>
                        ) : null}

                        {tasksByStatus[column.id].map((task) => (
                            <div
                                key={task.id}
                                draggable
                                onDragStart={(event) =>
                                    event.dataTransfer.setData("text/plain", task.id)
                                }
                                className="task-card"
                            >
                                {editingTaskId === task.id ? (
                                    <div className="task-edit">
                                        <input
                                            type="text"
                                            value={editDraft.title}
                                            onChange={(event) =>
                                                setEditDraft((prev) => ({
                                                    ...prev,
                                                    title: event.target.value,
                                                }))
                                            }
                                        />
                                        <textarea
                                            rows={2}
                                            value={editDraft.description}
                                            onChange={(event) =>
                                                setEditDraft((prev) => ({
                                                    ...prev,
                                                    description: event.target.value,
                                                }))
                                            }
                                        />
                                        <div className="button-row">
                                            <button type="button" className="ghost-button" onClick={() => saveEditing(task.id)}>
                                                Save
                                            </button>
                                            <button type="button" className="ghost-button" onClick={cancelEditing}>
                                                Cancel
                                            </button>
                                        </div>
                                    </div>
                                ) : (
                                    <>
                                        <strong>{task.title}</strong>
                                        <p>{task.description}</p>
                                    </>
                                )}

                                <div className="task-meta">
                                    <label className="task-meta__item">
                                        Priority
                                        <select
                                            value={task.priority}
                                            onChange={(event) =>
                                                handleUpdateTask(task.id, {
                                                    priority: event.target.value,
                                                })
                                            }
                                        >
                                            {PRIORITIES.map((priority) => (
                                                <option key={priority} value={priority}>
                                                    {priority}
                                                </option>
                                            ))}
                                        </select>
                                    </label>

                                    <label className="task-meta__item">
                                        Category
                                        <select
                                            value={task.category}
                                            onChange={(event) =>
                                                handleUpdateTask(task.id, {
                                                    category: event.target.value,
                                                })
                                            }
                                        >
                                            {CATEGORIES.map((category) => (
                                                <option key={category} value={category}>
                                                    {category}
                                                </option>
                                            ))}
                                        </select>
                                    </label>
                                </div>

                                {task.attachments.length ? (
                                    <div className="attachment-list">
                                        {task.attachments.map((file) => (
                                            <div key={file.url || file.name} className="attachment-item">
                                                {file.type && file.type.startsWith("image/") ? (
                                                    <img src={file.url} alt={file.name} />
                                                ) : (
                                                    <span className="attachment-pill">File</span>
                                                )}
                                                <span className="attachment-name">{file.name}</span>
                                            </div>
                                        ))}
                                    </div>
                                ) : null}

                                <div className="button-row">
                                    <button type="button" className="ghost-button" onClick={() => startEditing(task)}>
                                        Edit
                                    </button>
                                    <button type="button" className="ghost-button" onClick={() => handleDeleteTask(task.id)}>
                                        Delete
                                    </button>
                                </div>
                            </div>
                        ))}
                    </div>
                ))}
            </section>
        </div>
    );
}

export default KanbanBoard;
