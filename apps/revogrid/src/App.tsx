import React, { useEffect, useState } from "react";
import RevoTable from "./RevoTable.js";

declare const __DATA_REL_PATH__: string;
declare const __SCHEMA_REL_PATH__: string;
declare const __INITIAL_SCHEMA__: string;
declare const __INITIAL_DATA__: string;

type SyncStatus = "live" | "offline";

function SyncBadge({ status }: { status: SyncStatus }) {
  return (
    <div className="flex items-center gap-1.5 text-sm">
      <span
        className={`inline-block h-2 w-2 rounded-full ${
          status === "live" ? "bg-emerald-500 animate-pulse" : "bg-red-400"
        }`}
      />
      <span className={status === "live" ? "text-emerald-700" : "text-red-600"}>
        {status === "live" ? "live" : "offline"}
      </span>
    </div>
  );
}

export default function App() {
  const [syncStatus, setSyncStatus] = useState<SyncStatus>("offline");

  useEffect(() => {
    const hot = import.meta.hot;
    if (!hot) return;

    const onConnect = () => setSyncStatus("live");
    const onDisconnect = () => setSyncStatus("offline");

    hot.on("vite:ws:connect", onConnect);
    hot.on("vite:ws:disconnect", onDisconnect);
    setSyncStatus("live");

    return () => {
      hot.off("vite:ws:connect", onConnect);
      hot.off("vite:ws:disconnect", onDisconnect);
    };
  }, []);

  return (
    <div className="flex flex-col h-screen bg-white font-sans">
      <header className="flex items-center justify-between px-4 h-12 border-b border-gray-200 shrink-0 bg-white">
        <div className="flex items-center gap-3">
          <span className="text-base font-semibold text-gray-900">terratable</span>
          <span className="text-xs text-gray-400 font-mono bg-gray-100 px-2 py-0.5 rounded">
            RevoGrid
          </span>
        </div>
        <SyncBadge status={syncStatus} />
      </header>

      <RevoTable
        initialSchemaRaw={__INITIAL_SCHEMA__}
        initialDataRaw={__INITIAL_DATA__}
        dataRelPath={__DATA_REL_PATH__}
        schemaRelPath={__SCHEMA_REL_PATH__}
      />
    </div>
  );
}
