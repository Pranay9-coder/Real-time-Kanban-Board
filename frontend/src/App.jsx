import React from "react";
import KanbanBoard from "./components/KanbanBoard";

function App() {
  return (
    <div className="app-shell">
      <header className="app-header">
        <p className="app-kicker">Live Workspace</p>
        <h1 className="app-title">Real-time Kanban Board</h1>
        <p className="app-subtitle">
          Coordinate tasks, priorities, and progress with instant updates.
        </p>
      </header>
      <KanbanBoard />
    </div>
  );
}

export default App;
