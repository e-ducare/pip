"use client";

import { ChevronDown, Download, FileSpreadsheet, FileText } from "lucide-react";
import { useEffect, useRef, useState } from "react";

export function ExportProjectButton({ projectId }: { projectId: string }) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;

    function handlePointerDown(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
      }
    }

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  function startDownload(format: "csv" | "xlsx") {
    setOpen(false);
    const link = document.createElement("a");
    link.href = `/api/projects/${projectId}/export?format=${format}`;
    link.style.display = "none";
    document.body.appendChild(link);
    link.click();
    link.remove();
  }

  return (
    <div ref={containerRef} className="relative inline-block shrink-0">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
        className="inline-flex shrink-0 items-center gap-1.5 rounded-[3px] border border-grass bg-grass px-3.5 py-2.5 text-xs font-semibold text-gallifrey transition-colors hover:bg-grass-mid focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <Download aria-hidden="true" className="size-3.5" />
        <span>Export File</span>
        <ChevronDown
          aria-hidden="true"
          className={`size-3.5 transition-transform duration-150 ${open ? "rotate-180" : ""}`}
        />
      </button>

      {open && (
        <div
          role="menu"
          aria-label="Export file format"
          className="absolute right-0 z-20 mt-1.5 w-48 overflow-hidden rounded-lg border border-grey-mid bg-gallifrey py-1 shadow-lg"
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => startDownload("csv")}
            className="flex w-full items-center gap-2.5 px-3.5 py-2.5 text-left text-xs font-semibold text-body transition-colors hover:bg-cucumber hover:text-grass-dark focus-visible:bg-cucumber focus-visible:outline-none"
          >
            <FileText aria-hidden="true" className="size-4 shrink-0 text-grass" />
            <span>Export to CSV</span>
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => startDownload("xlsx")}
            className="flex w-full items-center gap-2.5 px-3.5 py-2.5 text-left text-xs font-semibold text-body transition-colors hover:bg-cucumber hover:text-grass-dark focus-visible:bg-cucumber focus-visible:outline-none"
          >
            <FileSpreadsheet aria-hidden="true" className="size-4 shrink-0 text-grass" />
            <span>Export to Excel</span>
          </button>
        </div>
      )}
    </div>
  );
}
