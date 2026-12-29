"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { ProgramOption } from "@/lib/projects";
import { InfrastructureForm } from "./infrastructure-form";

type Step = "program" | "projectType" | "infrastructureForm";

export function NewProjectFlow({ programs }: { programs: ProgramOption[] }) {
  const router = useRouter();
  const [step, setStep] = useState<Step>("program");
  const [selectedProgramId, setSelectedProgramId] = useState(
    programs.length === 1 ? programs[0].id : "",
  );
  const [projectType, setProjectType] = useState("infrastructure");

  const selectedProgram = programs.find((program) => program.id === selectedProgramId) ?? null;

  function handleProgramSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedProgram) return;
    setStep("projectType");
  }

  function handleProjectTypeSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedProgram) return;

    if (projectType === "infrastructure") {
      setStep("infrastructureForm");
    } else {
      router.push(
        `/protected/projects/new/${projectType}?programId=${encodeURIComponent(selectedProgram.id)}`,
      );
    }
  }

  const breadcrumbSuffix =
    step === "program"
      ? "program"
      : step === "projectType"
        ? "project type"
        : "infrastructure form";

  return (
    <main>
      <div className="mb-17 flex items-center gap-3.75 max-sm:mb-12">
        <Image
          src="/images/educare-logo.png"
          alt="E-ducare logo"
          width={44}
          height={44}
          className="size-11 rounded-full bg-semi-courgette"
        />
        <div>
          <p className="mb-1.75 text-[10px] font-bold tracking-[0.16em] text-grass uppercase">
            E-ducare / {breadcrumbSuffix}
          </p>
          <h1 className="text-[clamp(24px,4vw,34px)] leading-[normal] font-bold tracking-[-0.04em]">
            Project Funding
          </h1>
        </div>
      </div>

      {step === "program" && (
        <section className="max-w-155 pb-15" aria-labelledby="program-select-title">
          <p className="mb-1.75 text-[10px] font-bold tracking-[0.16em] text-grass uppercase">
            Step 1 of 2 · Program
          </p>
          <h2
            id="program-select-title"
            className="max-w-140 text-[clamp(36px,6vw,62px)] leading-[1.08] font-bold tracking-[-0.045em]"
          >
            Which program is this project for?
          </h2>
          <p className="mt-4.5 mb-9 max-w-110 text-base leading-[1.6] text-grey-ink">
            Select the program you manage before choosing your project type.
          </p>

          {programs.length === 0 ? (
            <div className="rounded-lg border border-grey-mid bg-grey-light p-6">
              <p className="text-sm font-semibold text-body">No programs assigned</p>
              <p className="mt-2 text-sm leading-relaxed text-grey-ink">
                Your account does not currently manage any programs. Ask an E-ducare administrator
                to assign a program before submitting a project request.
              </p>
              <button
                className="mt-6 flex w-full cursor-not-allowed items-center justify-between rounded-[3px] border border-grass bg-grass py-3.75 pr-4.25 pl-5 text-[13px] leading-[normal] font-bold text-gallifrey opacity-45"
                type="button"
                disabled
              >
                <span>Continue</span>
                <span aria-hidden="true">→</span>
              </button>
            </div>
          ) : (
            <form onSubmit={handleProgramSubmit}>
              <fieldset className="grid gap-3.25">
                <legend className="sr-only">Program</legend>
                {programs.map((program) => (
                  <label
                    key={program.id}
                    htmlFor={`program-${program.id}`}
                    className="group flex cursor-pointer items-center gap-4 rounded-lg border border-grey-mid bg-gallifrey p-5 text-lg tracking-[-0.025em] transition-colors duration-180 has-checked:border-grass has-checked:bg-cucumber"
                  >
                    <input
                      id={`program-${program.id}`}
                      type="radio"
                      name="programId"
                      value={program.id}
                      checked={selectedProgramId === program.id}
                      onChange={(event) => setSelectedProgramId(event.target.value)}
                      className="size-4.5 shrink-0 cursor-pointer accent-grass"
                    />
                    <span className="text-xl leading-[1.2] font-semibold">{program.name}</span>
                  </label>
                ))}
              </fieldset>
              <button
                className="mt-6.25 flex w-full cursor-pointer items-center justify-between rounded-[3px] border border-grass bg-grass py-3.75 pr-4.25 pl-5 text-[13px] leading-[normal] font-bold text-gallifrey transition-[translate,background-color] duration-180 enabled:hover:-translate-y-0.5 enabled:hover:bg-grass-mid disabled:cursor-not-allowed disabled:opacity-45"
                type="submit"
                disabled={!selectedProgram}
              >
                <span>Continue</span>
                <span aria-hidden="true">→</span>
              </button>
            </form>
          )}
        </section>
      )}

      {step === "projectType" && selectedProgram && (
        <section className="max-w-155 pb-15" aria-labelledby="project-type-title">
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-courgette bg-cucumber px-4 py-3">
            <div>
              <p className="text-[10px] font-bold tracking-[0.14em] text-grass-dark uppercase">
                Selected program
              </p>
              <p className="text-sm font-semibold text-body">{selectedProgram.name}</p>
            </div>
            <button
              type="button"
              onClick={() => setStep("program")}
              className="cursor-pointer text-xs font-semibold text-grass underline underline-offset-2 hover:text-grass-dark"
            >
              Change program
            </button>
          </div>

          <p className="mb-1.75 text-[10px] font-bold tracking-[0.16em] text-grass uppercase">
            Step 2 of 2 · Start your request
          </p>
          <h2
            id="project-type-title"
            className="max-w-140 text-[clamp(36px,6vw,62px)] leading-[1.08] font-bold tracking-[-0.045em]"
          >
            What type of project are you funding?
          </h2>
          <p className="mt-4.5 mb-9 max-w-110 text-base leading-[1.6] text-grey-ink">
            Choose the option that best describes the support you need.
          </p>

          <form onSubmit={handleProjectTypeSubmit}>
            <fieldset className="grid gap-3.25">
              <legend className="sr-only">Project type</legend>
              <label
                className="group flex cursor-pointer items-start gap-4 rounded-lg border border-grey-mid bg-gallifrey p-5 text-lg tracking-[-0.025em] transition-colors duration-180 has-checked:border-grass has-checked:bg-cucumber"
                htmlFor="infrastructure"
              >
                <input
                  id="infrastructure"
                  type="radio"
                  name="projectType"
                  value="infrastructure"
                  checked={projectType === "infrastructure"}
                  onChange={(event) => setProjectType(event.target.value)}
                  className="mt-0.75 size-4.5 shrink-0 cursor-pointer accent-grass"
                />
                <span className="grid gap-1.5">
                  <span className="text-xl leading-[1.2] font-semibold">Infrastructure</span>
                  <span className="hidden text-[13px] leading-normal font-normal text-grey-ink group-has-checked:block">
                    This project involves building or improving schools, colleges, and related
                    facilities.
                  </span>
                </span>
              </label>
              <label
                className="group flex cursor-pointer items-start gap-4 rounded-lg border border-grey-mid bg-gallifrey p-5 text-lg tracking-[-0.025em] transition-colors duration-180 has-checked:border-grass has-checked:bg-cucumber"
                htmlFor="sponsorship"
              >
                <input
                  id="sponsorship"
                  type="radio"
                  name="projectType"
                  value="sponsorship"
                  checked={projectType === "sponsorship"}
                  onChange={(event) => setProjectType(event.target.value)}
                  className="mt-0.75 size-4.5 shrink-0 cursor-pointer accent-grass"
                />
                <span className="grid gap-1.5">
                  <span className="text-xl leading-[1.2] font-semibold">Sponsorship</span>
                  <span className="hidden text-[13px] leading-normal font-normal text-grey-ink group-has-checked:block">
                    This project provides sponsorship to support a child&apos;s education and
                    well-being.
                  </span>
                </span>
              </label>
            </fieldset>
            <button
              className="mt-6.25 flex w-full cursor-pointer items-center justify-between rounded-[3px] border border-grass bg-grass py-3.75 pr-4.25 pl-5 text-[13px] leading-[normal] font-bold text-gallifrey transition-[translate,background-color] duration-180 enabled:hover:-translate-y-0.5 enabled:hover:bg-grass-mid disabled:cursor-not-allowed disabled:opacity-45"
              type="submit"
              disabled={!projectType}
            >
              <span>Confirm</span>
              <span aria-hidden="true">→</span>
            </button>
          </form>
        </section>
      )}

      {step === "infrastructureForm" && selectedProgram && (
        <div>
          <div className="mb-8 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-courgette bg-cucumber px-4 py-3">
            <div>
              <p className="text-[10px] font-bold tracking-[0.14em] text-grass-dark uppercase">
                Program · Infrastructure request
              </p>
              <p className="text-sm font-semibold text-body">{selectedProgram.name}</p>
            </div>
            <button
              type="button"
              onClick={() => setStep("projectType")}
              className="cursor-pointer text-xs font-semibold text-grass underline underline-offset-2 hover:text-grass-dark"
            >
              Back to selection
            </button>
          </div>
          <InfrastructureForm programId={selectedProgram.id} role="applicant" isReviewing={false} />
        </div>
      )}
    </main>
  );
}
