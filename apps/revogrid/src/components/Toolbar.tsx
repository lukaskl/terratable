interface ToolbarProps {
  onAddRow: () => void;
  onDeleteRow: () => void;
  canDelete: boolean;
}

const BUTTON_CLASS =
  "text-xs font-medium text-gray-700 bg-white border border-gray-300 rounded px-2.5 py-1 hover:bg-gray-100";

export function Toolbar({ onAddRow, onDeleteRow, canDelete }: ToolbarProps) {
  return (
    <div className="flex items-center gap-2 px-3 py-1.5 border-b border-gray-200 bg-gray-50 shrink-0">
      <button type="button" onClick={onAddRow} className={BUTTON_CLASS}>
        + Add row
      </button>
      <button
        type="button"
        onClick={onDeleteRow}
        disabled={!canDelete}
        className={`${BUTTON_CLASS} disabled:opacity-40 disabled:cursor-not-allowed`}
      >
        Delete row
      </button>
    </div>
  );
}
