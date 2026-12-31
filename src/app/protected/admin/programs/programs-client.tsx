"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Fragment, useEffect, useRef, useState } from "react";
import { AlertTriangle, Check, ChevronDown, PencilLine, Plus, X } from "lucide-react";
import type { ProjectStatus, ProjectType } from "@/lib/project-validation";
import type { AdminProgram, ProgramManager } from "../types";
import { deleteProgram as deleteProgramAction, saveProgram } from "./actions";

type ProjectTypeFilter = "all" | ProjectType;

const PROJECT_TYPE_FILTER_OPTIONS: Array<{ value: ProjectTypeFilter; label: string }> = [
  { value: "all", label: "All" },
  { value: "infrastructure", label: "Infrastructure" },
  { value: "sponsorship", label: "Sponsorship" },
];

const PROJECT_STATUS_BADGE: Record<ProjectStatus, { label: string; className: string }> = {
  in_progress: {
    label: "In Progress",
    className: "border-courgette bg-cucumber text-grass-dark",
  },
  submitted: {
    label: "Submitted",
    className: "border-grey-mid bg-grey-light text-body",
  },
  needs_revision: {
    label: "Needs Revision",
    className: "border-red-300 bg-red-50 text-red-700",
  },
  approved: {
    label: "Approved",
    className: "border-grass/30 bg-cucumber text-grass-dark",
  },
};

const displayDateFormatter = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
});

function formatCreatedDate(isoTimestamp: string): string {
  const date = new Date(isoTimestamp);
  return Number.isNaN(date.getTime()) ? isoTimestamp : displayDateFormatter.format(date);
}

export default function ProgramsClient({
  initialPrograms,
  availableManagers,
}: {
  initialPrograms: AdminProgram[];
  availableManagers: ProgramManager[];
}) {
  const router = useRouter();
  const [isAddProgramOpen, setIsAddProgramOpen] = useState(false);
  const [isDeleteConfirmOpen, setIsDeleteConfirmOpen] = useState(false);
  const [deleteAcknowledged, setDeleteAcknowledged] = useState(false);
  const [editingProgram, setEditingProgram] = useState<AdminProgram | null>(null);
  const [programName, setProgramName] = useState("");
  const [selectedManagerId, setSelectedManagerId] = useState("");
  const [isManagerMenuOpen, setIsManagerMenuOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [expandedProgramIds, setExpandedProgramIds] = useState<Set<string>>(() =>
    initialPrograms.length === 1 ? new Set([initialPrograms[0].id]) : new Set(),
  );
  const [projectTypeFilterByProgram, setProjectTypeFilterByProgram] = useState<
    Record<string, ProjectTypeFilter>
  >({});
  const managerMenuRef = useRef<HTMLDivElement>(null);

  function toggleProgramExpanded(programId: string) {
    setExpandedProgramIds((current) => {
      const next = new Set(current);
      if (next.has(programId)) {
        next.delete(programId);
      } else {
        next.add(programId);
      }
      return next;
    });
  }

  function setProgramTypeFilter(programId: string, filter: ProjectTypeFilter) {
    setProjectTypeFilterByProgram((current) => ({
      ...current,
      [programId]: filter,
    }));
  }

  const selectedManager =
    [...availableManagers, ...(editingProgram?.managers ?? [])].find(
      (manager) => manager.id === selectedManagerId,
    ) ?? null;

  const hasProgramChanges =
    editingProgram !== null &&
    (programName.trim() !== editingProgram.name ||
      selectedManagerId !== (editingProgram.managers[0]?.id ?? ""));

  useEffect(() => {
    if (!isAddProgramOpen) return;

    function handleOutsideClick(event: MouseEvent) {
      const target = event.target;
      if (target instanceof Node && !managerMenuRef.current?.contains(target)) {
        setIsManagerMenuOpen(false);
      }
    }

    function handleEscape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        if (isDeleteConfirmOpen) {
          setIsDeleteConfirmOpen(false);
          setDeleteAcknowledged(false);
        } else {
          setIsManagerMenuOpen(false);
        }
      }
    }

    document.addEventListener("click", handleOutsideClick);
    window.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("click", handleOutsideClick);
      window.removeEventListener("keydown", handleEscape);
    };
  }, [isAddProgramOpen, isDeleteConfirmOpen, isManagerMenuOpen]);

  function closeAddProgramDialog() {
    setIsAddProgramOpen(false);
    setIsDeleteConfirmOpen(false);
    setDeleteAcknowledged(false);
    setEditingProgram(null);
    setIsManagerMenuOpen(false);
    setActionError(null);
  }

  function openDeleteConfirmation() {
    setDeleteAcknowledged(false);
    setIsManagerMenuOpen(false);
    setActionError(null);
    setIsDeleteConfirmOpen(true);
  }

  function closeDeleteConfirmation() {
    setIsDeleteConfirmOpen(false);
    setDeleteAcknowledged(false);
    setActionError(null);
  }

  async function handleDeleteProgram() {
    if (!editingProgram || !deleteAcknowledged || editingProgram.hasProjects || isDeleting) {
      return;
    }

    setIsDeleting(true);
    setActionError(null);
    try {
      const result = await deleteProgramAction(editingProgram.id);
      if (!result.ok) {
        setActionError(result.error);
        return;
      }
      closeAddProgramDialog();
      router.refresh();
    } catch {
      setActionError("Unable to delete program. Please try again.");
    } finally {
      setIsDeleting(false);
    }
  }

  function openAddProgramDialog() {
    setEditingProgram(null);
    setProgramName("");
    setSelectedManagerId("");
    setIsManagerMenuOpen(false);
    setActionError(null);
    setIsAddProgramOpen(true);
  }

  function openEditProgramDialog(program: AdminProgram) {
    setEditingProgram(program);
    setProgramName(program.name);
    setSelectedManagerId(program.managers[0]?.id ?? "");
    setIsManagerMenuOpen(false);
    setActionError(null);
    setIsAddProgramOpen(true);
  }

  async function handleSaveProgram(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = programName.trim();
    if (!name || !selectedManagerId || isSaving) return;

    setIsSaving(true);
    setActionError(null);
    try {
      const result = await saveProgram({
        ...(editingProgram ? { id: editingProgram.id } : {}),
        name,
        manager: { userId: selectedManagerId },
      });
      if (!result.ok) {
        setActionError(result.error);
        return;
      }
      closeAddProgramDialog();
      router.refresh();
    } catch {
      setActionError("Unable to save program. Please try again.");
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <>
      <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col">
        <div className="mb-9 text-center sm:mb-12">
          <Link
            href="/protected/admin"
            className="mb-3 inline-block text-sm text-grass hover:underline"
          ></Link>
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Programs</h1>
        </div>

        <div className="overflow-hidden rounded-2xl border border-grey-mid bg-gallifrey shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full min-w-150 border-collapse text-left">
              <thead className="bg-grey-light text-sm font-semibold text-body">
                <tr>
                  <th scope="col" className="px-5 py-4 sm:px-6">
                    PROGRAM NAME
                  </th>
                  <th scope="col" className="px-5 py-4 sm:px-6">
                    PROGRAM MANAGER
                  </th>
                  <th scope="col" className="px-5 py-4 sm:px-6">
                    PROJECTS
                  </th>
                  <th scope="col" className="px-5 py-4 text-center sm:px-6">
                    EDIT PROGRAM
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {initialPrograms.map((program) => {
                  const isExpanded = expandedProgramIds.has(program.id);
                  const activeFilter = projectTypeFilterByProgram[program.id] ?? "all";
                  const infrastructureCount = program.projects.filter(
                    (project) => project.projectType === "infrastructure",
                  ).length;
                  const sponsorshipCount = program.projects.filter(
                    (project) => project.projectType === "sponsorship",
                  ).length;
                  const filteredProjects =
                    activeFilter === "all"
                      ? program.projects
                      : program.projects.filter((project) => project.projectType === activeFilter);
                  const projectCountLabel = `${program.projects.length} project${program.projects.length === 1 ? "" : "s"}`;

                  return (
                    <Fragment key={program.id}>
                      <tr>
                        <td className="px-5 py-5 text-sm font-medium sm:px-6">{program.name}</td>
                        <td className="px-5 py-3 sm:px-6">
                          <p
                            className={
                              program.managers.length === 0
                                ? "text-slate-400"
                                : "text-sm font-medium"
                            }
                          >
                            {program.managers.map((manager) => manager.email).join(", ") || "—"}
                          </p>
                        </td>
                        <td className="px-5 py-3 sm:px-6">
                          <button
                            type="button"
                            aria-expanded={isExpanded}
                            aria-controls={`program-projects-${program.id}`}
                            onClick={() => toggleProgramExpanded(program.id)}
                            className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-grey-mid bg-grey-light px-3 py-1.5 text-xs font-semibold text-body transition hover:border-grass hover:bg-cucumber focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-grass-mid"
                          >
                            <span>{projectCountLabel}</span>
                            <ChevronDown
                              aria-hidden="true"
                              className={`size-3.5 text-grey-ink transition-transform ${
                                isExpanded ? "rotate-180" : ""
                              }`}
                            />
                          </button>
                        </td>
                        <td className="px-5 py-3 text-center sm:px-6">
                          <button
                            type="button"
                            aria-label={`Edit ${program.name}`}
                            onClick={() => openEditProgramDialog(program)}
                            className="inline-grid size-10 place-items-center rounded-lg text-grey-ink transition hover:bg-grey-light focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-grass-mid"
                          >
                            <PencilLine aria-hidden="true" className="size-6" />
                          </button>
                        </td>
                      </tr>

                      {isExpanded && (
                        <tr id={`program-projects-${program.id}`} className="bg-grey-light/60">
                          <td colSpan={4} className="px-4 py-4 sm:px-6">
                            {program.projects.length === 0 ? (
                              <div className="rounded-xl border border-grey-mid bg-gallifrey px-5 py-6 text-center text-sm text-grey-ink">
                                No projects created in this program yet.
                              </div>
                            ) : (
                              <div className="space-y-3">
                                <div className="flex flex-wrap items-center justify-between gap-3">
                                  <div
                                    role="group"
                                    aria-label={`Filter ${program.name} projects by type`}
                                    className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-grey-mid bg-gallifrey p-1"
                                  >
                                    {PROJECT_TYPE_FILTER_OPTIONS.map(({ value, label }) => {
                                      const count =
                                        value === "all"
                                          ? program.projects.length
                                          : value === "infrastructure"
                                            ? infrastructureCount
                                            : sponsorshipCount;
                                      const isSelected = activeFilter === value;
                                      return (
                                        <button
                                          key={value}
                                          type="button"
                                          aria-pressed={isSelected}
                                          onClick={() => setProgramTypeFilter(program.id, value)}
                                          className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-grass-mid ${
                                            isSelected
                                              ? "bg-grass text-gallifrey"
                                              : "text-grey-ink hover:bg-grey-light hover:text-body"
                                          }`}
                                        >
                                          <span>{label}</span>
                                          <span
                                            className={`tabular-nums ${
                                              isSelected ? "text-gallifrey/85" : "text-grey-ink"
                                            }`}
                                          >
                                            ({count})
                                          </span>
                                        </button>
                                      );
                                    })}
                                  </div>
                                </div>

                                <div className="overflow-hidden rounded-xl border border-grey-mid bg-gallifrey">
                                  <div className="overflow-x-auto">
                                    <table className="w-full min-w-145 border-collapse text-left text-xs">
                                      <thead className="border-b border-grey-mid bg-grey-light/70 text-[11px] font-semibold tracking-wide text-grey-ink uppercase">
                                        <tr>
                                          <th scope="col" className="px-4 py-3 sm:px-5">
                                            Project Name
                                          </th>
                                          <th scope="col" className="px-4 py-3 sm:px-5">
                                            Status
                                          </th>
                                          <th scope="col" className="px-4 py-3 sm:px-5">
                                            Date Created
                                          </th>
                                          <th scope="col" className="px-4 py-3 sm:px-5">
                                            Created By
                                          </th>
                                        </tr>
                                      </thead>
                                      <tbody className="divide-y divide-slate-200">
                                        {filteredProjects.map((project) => {
                                          const badge =
                                            PROJECT_STATUS_BADGE[project.status] ??
                                            PROJECT_STATUS_BADGE.submitted;
                                          const typeLabel =
                                            project.projectType === "sponsorship"
                                              ? "Sponsorship"
                                              : "Infrastructure";

                                          return (
                                            <tr
                                              key={project.id}
                                              className="transition-colors hover:bg-grey-light/40"
                                            >
                                              <td className="px-4 py-3.5 sm:px-5">
                                                <Link
                                                  href={`/protected/projects/${project.id}`}
                                                  className="text-sm font-semibold text-grass hover:text-grass-dark hover:underline"
                                                >
                                                  {project.title}
                                                </Link>
                                                <p className="mt-0.5 text-[11px] font-medium text-grey-ink">
                                                  {typeLabel}
                                                </p>
                                              </td>
                                              <td className="px-4 py-3.5 sm:px-5">
                                                <span
                                                  className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold whitespace-nowrap ${badge.className}`}
                                                >
                                                  {badge.label}
                                                </span>
                                              </td>
                                              <td className="px-4 py-3.5 text-sm whitespace-nowrap text-body sm:px-5">
                                                {formatCreatedDate(project.createdAt)}
                                              </td>
                                              <td className="px-4 py-3.5 sm:px-5">
                                                <p className="text-sm font-medium text-body">
                                                  {project.createdByName}
                                                </p>
                                                {project.createdByEmail && (
                                                  <p className="mt-0.5 text-xs text-grey-ink">
                                                    {project.createdByEmail}
                                                  </p>
                                                )}
                                              </td>
                                            </tr>
                                          );
                                        })}
                                        {filteredProjects.length === 0 && (
                                          <tr>
                                            <td
                                              colSpan={4}
                                              className="px-4 py-6 text-center text-sm text-grey-ink sm:px-5"
                                            >
                                              No {activeFilter} projects in this program yet.
                                            </td>
                                          </tr>
                                        )}
                                      </tbody>
                                    </table>
                                  </div>
                                </div>
                              </div>
                            )}
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
                {initialPrograms.length === 0 && (
                  <tr>
                    <td
                      colSpan={4}
                      className="px-5 py-10 text-center text-sm text-slate-500 sm:px-6"
                    >
                      No programs yet. Click Add Program to create one.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="mt-7 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={openAddProgramDialog}
            className="inline-flex min-h-12 items-center gap-3 rounded-xl border border-grey-mid bg-gallifrey px-5 py-3 font-semibold text-body shadow-sm transition hover:bg-cucumber focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-grass-mid"
          >
            <span className="grid size-5 place-items-center rounded-md bg-grass text-gallifrey">
              <Plus aria-hidden="true" className="size-4" />
            </span>
            Add Program
          </button>
        </div>
      </div>

      {isAddProgramOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/55 p-4"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeAddProgramDialog();
          }}
        >
          <section
            aria-labelledby="create-program-title"
            aria-modal="true"
            className="w-full max-w-lg rounded-2xl border border-grey-mid bg-gallifrey p-6 shadow-2xl sm:p-8"
            role="dialog"
          >
            <div className="mb-7 flex items-center justify-between">
              <h2
                id="create-program-title"
                className="text-xl font-medium underline decoration-black/30 underline-offset-8"
              >
                {editingProgram === null ? "Create New Program" : "Edit Program"}
              </h2>
              <button
                type="button"
                aria-label="Close"
                onClick={closeAddProgramDialog}
                className="grid size-9 place-items-center rounded-lg text-grey-ink hover:bg-grey-light focus-visible:outline-2 focus-visible:outline-grass-mid"
              >
                <X aria-hidden="true" className="size-5" />
              </button>
            </div>

            <form onSubmit={handleSaveProgram} className="space-y-6">
              <div>
                <label htmlFor="program-name" className="mb-2 block text-base font-medium">
                  Program Name
                </label>
                <div className="relative">
                  <input
                    id="program-name"
                    type="text"
                    maxLength={100}
                    required
                    value={programName}
                    onChange={(event) => setProgramName(event.target.value)}
                    placeholder="Please enter the program name here"
                    className="min-h-16 w-full rounded-xl border border-grey-mid bg-gallifrey px-4 pb-5 pt-3 text-sm text-body shadow-sm placeholder:text-grey-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-grass-mid"
                  />
                  <span className="pointer-events-none absolute right-3 bottom-2 text-xs text-grey-ink">
                    {programName.length}/100
                  </span>
                </div>
              </div>

              <div ref={managerMenuRef} className="relative">
                <label id="program-manager-label" className="mb-2 block text-base font-medium">
                  Program Manager
                </label>
                <button
                  type="button"
                  aria-labelledby="program-manager-label"
                  aria-controls="program-manager-options"
                  aria-haspopup="listbox"
                  aria-expanded={isManagerMenuOpen}
                  onClick={() => setIsManagerMenuOpen((isOpen) => !isOpen)}
                  className="inline-flex min-h-11 items-center gap-3 rounded-xl border border-grey-mid bg-gallifrey px-3.5 text-sm font-semibold text-body shadow-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-grass-mid"
                >
                  {selectedManager?.email || "SELECT MANAGER"}
                  <ChevronDown aria-hidden="true" className="size-5 text-grey-ink" />
                </button>
                {isManagerMenuOpen && (
                  <ul
                    id="program-manager-options"
                    aria-labelledby="program-manager-label"
                    className="mt-1 max-h-48 w-72 overflow-y-auto rounded-xl border border-grey-mid bg-gallifrey p-1.5 shadow-lg"
                    role="listbox"
                  >
                    {availableManagers.length > 0 ? (
                      availableManagers.map((manager) => {
                        const isSelected = selectedManagerId === manager.id;
                        return (
                          <li key={manager.id} role="option" aria-selected={isSelected}>
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedManagerId(manager.id);
                                setIsManagerMenuOpen(false);
                              }}
                              className={`flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-sm font-medium text-body hover:bg-grey-light focus-visible:outline-2 focus-visible:outline-grass-mid ${
                                isSelected ? "bg-cucumber/60" : ""
                              }`}
                            >
                              <span>{manager.email}</span>
                              {isSelected && (
                                <Check aria-hidden="true" className="size-4 text-grass" />
                              )}
                            </button>
                          </li>
                        );
                      })
                    ) : (
                      <li className="px-3 py-2 text-sm text-grey-ink">
                        No users with the program_manager role found.
                      </li>
                    )}
                  </ul>
                )}
              </div>

              {actionError && !isDeleteConfirmOpen && (
                <p role="alert" className="text-sm text-red-700">
                  {actionError}
                </p>
              )}

              <div
                className={editingProgram === null ? "" : "flex items-center justify-between gap-4"}
              >
                <button
                  type="submit"
                  disabled={
                    isSaving ||
                    !programName.trim() ||
                    !selectedManagerId ||
                    (editingProgram !== null && !hasProgramChanges)
                  }
                  className="min-h-11 rounded-lg bg-grass px-5 py-3 text-sm font-semibold text-gallifrey transition hover:bg-grass-dark disabled:cursor-not-allowed disabled:bg-grey-mid disabled:text-body disabled:opacity-100 disabled:hover:bg-grey-mid"
                >
                  {isSaving
                    ? "SAVING..."
                    : editingProgram === null
                      ? "ADD PROGRAM"
                      : "SAVE CHANGES"}
                </button>
                {editingProgram !== null && (
                  <div className="flex flex-col items-end gap-1">
                    <button
                      type="button"
                      onClick={openDeleteConfirmation}
                      disabled={editingProgram.hasProjects || isSaving}
                      className="min-h-11 rounded-lg bg-red-600 px-5 py-3 text-sm font-semibold text-white transition hover:bg-red-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-600 disabled:hover:bg-slate-300"
                    >
                      DELETE
                    </button>
                    {editingProgram.hasProjects && (
                      <span className="text-right text-xs text-slate-600">
                        Can&apos;t delete a program with projects.
                      </span>
                    )}
                  </div>
                )}
              </div>
            </form>
          </section>
        </div>
      )}

      {isDeleteConfirmOpen && editingProgram && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center overflow-y-auto bg-black/70 p-4"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeDeleteConfirmation();
          }}
        >
          <section
            aria-labelledby="delete-program-title"
            aria-modal="true"
            className="w-full max-w-2xl rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl sm:p-9"
            role="alertdialog"
          >
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-3">
                <span className="grid size-11 shrink-0 place-items-center rounded-full bg-red-50 text-red-600">
                  <AlertTriangle aria-hidden="true" className="size-6" />
                </span>
                <h2
                  id="delete-program-title"
                  className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl"
                >
                  Deleting program
                </h2>
              </div>
              <button
                type="button"
                aria-label="Return to edit program"
                onClick={closeDeleteConfirmation}
                className="grid size-9 shrink-0 place-items-center rounded-lg text-grey-ink transition hover:bg-grey-light hover:text-body focus-visible:outline-2 focus-visible:outline-grass-mid"
              >
                <X aria-hidden="true" className="size-5" />
              </button>
            </div>

            <p className="mt-8 text-lg leading-relaxed text-slate-800 sm:text-xl">
              Are you sure you would like to delete{" "}
              <span className="font-semibold">{editingProgram.name}</span>?
            </p>

            <label className="mt-5 flex cursor-pointer items-start gap-3 rounded-xl border border-red-100 bg-red-50/70 p-4 text-sm leading-6 text-slate-800 sm:text-base">
              <input
                type="checkbox"
                checked={deleteAcknowledged}
                onChange={(event) => setDeleteAcknowledged(event.target.checked)}
                className="mt-1 size-5 shrink-0 accent-red-600"
              />
              <span>
                I understand that this program and its associated data will be cleared from the
                system.
              </span>
            </label>

            {actionError && (
              <p role="alert" className="mt-4 text-sm text-red-700">
                {actionError}
              </p>
            )}

            <div className="mt-8 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={closeDeleteConfirmation}
                disabled={isDeleting}
                className="min-h-11 rounded-xl border border-grey-mid bg-gallifrey px-5 py-3 text-sm font-semibold text-body transition hover:bg-grey-light focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-grass-mid"
              >
                CANCEL
              </button>
              <button
                type="button"
                onClick={handleDeleteProgram}
                disabled={!deleteAcknowledged || isDeleting}
                className="min-h-11 rounded-xl bg-red-600 px-5 py-3 text-sm font-semibold text-white transition hover:bg-red-700 disabled:cursor-not-allowed disabled:bg-red-300 disabled:hover:bg-red-300"
              >
                {isDeleting ? "DELETING..." : "DELETE PROGRAM"}
              </button>
            </div>
          </section>
        </div>
      )}
    </>
  );
}
