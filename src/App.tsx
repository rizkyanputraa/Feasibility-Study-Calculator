import { useEffect, useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  Database,
  AlertTriangle,
  Moon,
  Sun,
  FolderKanban,
  Sparkles,
} from 'lucide-react';
import type { ProjectState, SavedProject } from './types/feasibility';
import {
  calculateFeasibility,
  resizeNumberArray,
  validateProjectState,
} from './utils/feasibilityEngine';
import {
  createAlternativeSampleProjectState,
  createEmptyNotes,
  createEmptyProjectState,
  createSampleProjectState,
} from './utils/sampleData';
import {
  ACTIVE_PROJECT_STORAGE_KEY,
  PROJECTS_STORAGE_KEY,
  duplicateSavedProject,
  generateProjectId,
  loadInitialProjectWorkspace,
  normalizeProjectNotes,
  normalizeProjectState,
} from './utils/projectStorage';
import { SummaryBar } from './components/SummaryBar';
import { GeneralParamsStep } from './components/steps/GeneralParamsStep';
import { RevenueStep } from './components/steps/RevenueStep';
import { InvestmentStep } from './components/steps/InvestmentStep';
import { OpexStep } from './components/steps/OpexStep';
import { ResultsAnalysisStep } from './components/steps/ResultsAnalysisStep';
import { PrintReport } from './components/PrintReport';
import { ProjectManagerModal } from './components/ProjectManagerModal';
import { AiDocumentImportModal } from './components/AiDocumentImportModal';

const THEME_STORAGE_KEY = 'feasibility_study_theme_v1';

const STEPS = [
  { id: 1, title: 'Parameter Umum', shortLabel: '1. Parameter', dotColor: 'bg-[#007AFF]' },
  { id: 2, title: 'Pendapatan', shortLabel: '2. Pendapatan', dotColor: 'bg-[#34C759]' },
  { id: 3, title: 'Investasi', shortLabel: '3. Investasi', dotColor: 'bg-[#FF9500]' },
  { id: 4, title: 'Biaya Operasional', shortLabel: '4. Biaya Ops', dotColor: 'bg-[#AF52DE]' },
  { id: 5, title: 'Hasil & Analisis', shortLabel: '5. Hasil & Analisis', dotColor: 'bg-[#00C7BE]' },
] as const;

function loadInitialDarkMode(): boolean {
  try {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'dark') return true;
    if (saved === 'light') return false;
  } catch {
    // Ignore storage issues
  }
  return false;
}

export default function App() {
  const [workspace, setWorkspace] = useState<{
    projects: SavedProject[];
    activeProjectId: string;
  }>(() => loadInitialProjectWorkspace());
  const [isDark, setIsDark] = useState<boolean>(() => loadInitialDarkMode());
  const [activeStep, setActiveStep] = useState<number>(1);
  const [confirmReset, setConfirmReset] = useState<boolean>(false);
  const [isProjectsModalOpen, setIsProjectsModalOpen] = useState<boolean>(false);
  const [isAiImportOpen, setIsAiImportOpen] = useState<boolean>(false);

  const activeProject = useMemo(
    () =>
      workspace.projects.find((p) => p.id === workspace.activeProjectId) ??
      workspace.projects[0],
    [workspace],
  );
  const state = activeProject.state;

  const setState = (updater: ProjectState | ((prev: ProjectState) => ProjectState)) => {
    setWorkspace((prev) => {
      const targetId =
        prev.projects.find((p) => p.id === prev.activeProjectId)?.id ??
        prev.projects[0].id;
      const now = new Date().toISOString();
      return {
        ...prev,
        projects: prev.projects.map((proj) => {
          if (proj.id !== targetId) return proj;
          const nextState =
            typeof updater === 'function' ? updater(proj.state) : updater;
          return {
            ...proj,
            updatedAt: now,
            state: nextState,
          };
        }),
      };
    });
  };

  // Sync dark mode class on <html> and persist preference
  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, isDark ? 'dark' : 'light');
    } catch {
      // Ignore storage issues
    }
  }, [isDark]);

  // Auto-save multi-project workspace to localStorage whenever workspace changes
  useEffect(() => {
    try {
      window.localStorage.setItem(
        PROJECTS_STORAGE_KEY,
        JSON.stringify(workspace.projects),
      );
      window.localStorage.setItem(
        ACTIVE_PROJECT_STORAGE_KEY,
        workspace.activeProjectId,
      );
    } catch {
      // Ignore storage quota issues silently
    }
  }, [workspace]);

  // Real-time feasibility calculation (no "Calculate" button needed)
  const result = useMemo(() => calculateFeasibility(state), [state]);
  const validation = useMemo(() => validateProjectState(state), [state]);

  const handleDurationChange = (newDuration: number) => {
    const clamped = Math.max(1, Math.min(30, Math.round(newDuration || 1)));
    setState((prev) => ({
      ...prev,
      general: { ...prev.general, duration: clamped },
      revenues: prev.revenues.map((r) => ({
        ...r,
        yearlyValues: resizeNumberArray(r.yearlyValues, clamped, r.yearlyValues[0] ?? 0),
        customEscalationRates: resizeNumberArray(
          r.customEscalationRates,
          clamped,
          r.fixedEscalationRate ?? 0,
        ),
      })),
      investments: prev.investments.map((inv) => ({
        ...inv,
        stagedAmounts: resizeNumberArray(inv.stagedAmounts, clamped + 1, 0),
      })),
      opex: prev.opex.map((o) => ({
        ...o,
        yearlyValues: resizeNumberArray(o.yearlyValues, clamped, o.yearlyValues[0] ?? 0),
        customEscalationRates: resizeNumberArray(
          o.customEscalationRates,
          clamped,
          o.fixedEscalationRate ?? 0,
        ),
      })),
    }));
  };

  const handleLoadSample = () => {
    setState(createSampleProjectState());
    setConfirmReset(false);
  };

  const handleReset = () => {
    if (!confirmReset) {
      setConfirmReset(true);
      window.setTimeout(() => setConfirmReset(false), 5000);
      return;
    }
    const empty = createEmptyProjectState();
    setState(empty);
    setActiveStep(1);
    setConfirmReset(false);
  };

  const handleCreateProject = (newState: ProjectState) => {
    const created: SavedProject = {
      id: generateProjectId(),
      updatedAt: new Date().toISOString(),
      state: newState,
    };
    setWorkspace((prev) => ({
      projects: [...prev.projects, created],
      activeProjectId: created.id,
    }));
    setActiveStep(1);
    setConfirmReset(false);
  };

  const handleDuplicateProject = (id: string) => {
    setWorkspace((prev) => {
      const target = prev.projects.find((p) => p.id === id);
      if (!target) return prev;
      const cloned = duplicateSavedProject(target);
      return {
        projects: [...prev.projects, cloned],
        activeProjectId: cloned.id,
      };
    });
  };

  const handleDeleteProject = (id: string) => {
    setWorkspace((prev) => {
      if (prev.projects.length <= 1) return prev;
      const remaining = prev.projects.filter((p) => p.id !== id);
      const nextActive =
        prev.activeProjectId === id ? remaining[0].id : prev.activeProjectId;
      return {
        projects: remaining,
        activeProjectId: nextActive,
      };
    });
  };

  return (
    <div className="min-h-screen bg-[#F2F2F7] dark:bg-[#000000] text-slate-900 dark:text-slate-100 flex flex-col transition-colors duration-200">
      {/* iOS Translucent Top Navigation Bar */}
      <header className="bg-white/80 dark:bg-[#1C1C1E]/85 backdrop-blur-xl border-b border-black/[0.08] dark:border-white/[0.1] print:hidden transition-colors">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              setActiveStep(1);
            }}
            className="text-lg sm:text-xl font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0"
          >
            Feasibility Study Calculator
          </a>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setIsAiImportOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] rounded-xl bg-gradient-to-r from-[#5856D6]/12 to-[#007AFF]/12 dark:from-[#5E5CE6]/25 dark:to-[#0A84FF]/25 text-[#4F46E5] dark:text-[#93C5FD] text-xs sm:text-sm font-semibold hover:from-[#5856D6]/20 hover:to-[#007AFF]/20 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Sparkles className="w-4 h-4" aria-hidden="true" />
              <span>Impor AI</span>
            </button>

            <button
              type="button"
              onClick={() => setIsProjectsModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] rounded-xl bg-[#5856D6]/12 dark:bg-[#5E5CE6]/25 text-[#5856D6] dark:text-[#A78BFA] text-xs sm:text-sm font-semibold hover:bg-[#5856D6]/20 dark:hover:bg-[#5E5CE6]/35 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FolderKanban className="w-4 h-4" aria-hidden="true" />
              <span>Proyek ({workspace.projects.length})</span>
            </button>

            <button
              type="button"
              onClick={() => setIsDark((prev) => !prev)}
              aria-label={isDark ? 'Aktifkan mode terang' : 'Aktifkan mode gelap'}
              aria-pressed={isDark}
              className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] rounded-xl bg-[#F2F2F7] dark:bg-[#2C2C2E] text-slate-800 dark:text-slate-100 text-xs sm:text-sm font-medium hover:bg-[#E5E5EA] dark:hover:bg-[#3A3A3C] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isDark ? (
                <Sun className="w-4 h-4 text-[#FFD60A]" aria-hidden="true" />
              ) : (
                <Moon className="w-4 h-4 text-[#5856D6]" aria-hidden="true" />
              )}
              <span>{isDark ? 'Terang' : 'Gelap'}</span>
            </button>

            <button
              type="button"
              onClick={handleLoadSample}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-xl bg-[#007AFF]/12 dark:bg-[#0A84FF]/20 text-[#007AFF] dark:text-[#64D2FF] text-xs sm:text-sm font-medium hover:bg-[#007AFF]/20 dark:hover:bg-[#0A84FF]/30 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Database className="w-4 h-4" aria-hidden="true" />
              <span>Muat Contoh Data</span>
            </button>

            <button
              type="button"
              onClick={handleReset}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-xl text-xs sm:text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                confirmReset
                  ? 'bg-[#FF3B30] text-white hover:bg-[#D92D20]'
                  : 'bg-[#F2F2F7] dark:bg-[#2C2C2E] text-slate-700 dark:text-slate-200 hover:bg-[#E5E5EA] dark:hover:bg-[#3A3A3C]'
              }`}
            >
              <RotateCcw className="w-4 h-4" aria-hidden="true" />
              <span>{confirmReset ? 'Konfirmasi Reset?' : 'Reset'}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Persistent Real-Time Feasibility Indicators */}
      <SummaryBar
        result={result}
        discountRate={state.general.discountRate}
        projectName={state.general.projectName}
      />

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-5 sm:py-6 space-y-5 print:hidden">
        {/* iOS Segmented Control Stepper */}
        <nav
          aria-label="Langkah Analisis Kelayakan"
          className="bg-[#E5E5EA]/90 dark:bg-[#1C1C1E] border border-black/[0.04] dark:border-white/[0.08] rounded-2xl p-1.5 overflow-x-auto transition-colors"
        >
          <ol className="flex items-center gap-1 min-w-max sm:grid sm:grid-cols-5">
            {STEPS.map((step) => {
              const isActive = activeStep === step.id;
              const hasStepError =
                (step.id === 1 && Object.keys(validation.general).length > 0) ||
                (step.id === 2 && Object.keys(validation.revenues).length > 0) ||
                (step.id === 3 && Object.keys(validation.investments).length > 0) ||
                (step.id === 4 &&
                  (Object.keys(validation.opex).length > 0 ||
                    Boolean(validation.general.revenueSharingRate)));

              return (
                <li key={step.id} className="flex-1">
                  <button
                    type="button"
                    aria-current={isActive ? 'step' : undefined}
                    onClick={() => setActiveStep(step.id)}
                    className={`w-full flex items-center justify-center gap-2 px-3.5 py-2 min-h-[44px] rounded-[11px] text-xs sm:text-sm font-semibold transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                      isActive
                        ? 'bg-white dark:bg-[#2C2C2E] text-slate-900 dark:text-white shadow-[0_1px_4px_rgba(0,0,0,0.10)]'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <span>{step.shortLabel}</span>
                    {hasStepError && (
                      <AlertTriangle
                        className="w-3.5 h-3.5 shrink-0 text-[#FF3B30] dark:text-[#FF453A]"
                        aria-label="Ada input perlu diperbaiki"
                      />
                    )}
                  </button>
                </li>
              );
            })}
          </ol>
        </nav>

        {/* Global Validation Warning Banner if any errors exist */}
        {validation.hasErrors && (
          <div
            role="alert"
            className="rounded-2xl border border-[#FF3B30]/30 bg-[#FF3B30]/[0.08] dark:bg-[#FF453A]/[0.15] px-4 py-3 text-xs sm:text-sm text-[#C81E1E] dark:text-[#FF6961] flex items-center gap-2.5"
          >
            <AlertTriangle className="w-4 h-4 text-[#FF3B30] dark:text-[#FF453A] shrink-0" aria-hidden="true" />
            <span>
              Terdapat input yang tidak valid (angka negatif atau kolom wajib kosong). Periksa kolom bertanda merah untuk memastikan hasil akurat.
            </span>
          </div>
        )}

        {/* Active Step View */}
        {activeStep === 1 && (
          <GeneralParamsStep
            general={state.general}
            notes={normalizeProjectNotes(state.notes ?? createEmptyNotes())}
            errors={validation.general}
            onChange={(updated) =>
              setState((prev) => ({
                ...prev,
                general: { ...prev.general, ...updated },
              }))
            }
            onNotesChange={(updatedNotes) =>
              setState((prev) => ({
                ...prev,
                notes: updatedNotes,
              }))
            }
            onDurationChange={handleDurationChange}
            onOpenAiImport={() => setIsAiImportOpen(true)}
          />
        )}

        {activeStep === 2 && (
          <RevenueStep
            revenues={state.revenues}
            duration={state.general.duration}
            baseYear={state.general.baseYear}
            errors={validation.revenues}
            onChange={(revenues) => setState((prev) => ({ ...prev, revenues }))}
          />
        )}

        {activeStep === 3 && (
          <InvestmentStep
            investments={state.investments}
            initialWorkingCapital={state.general.initialWorkingCapital}
            returnWorkingCapital={state.general.returnWorkingCapital}
            duration={state.general.duration}
            baseYear={state.general.baseYear}
            workingCapitalError={validation.general.initialWorkingCapital}
            errors={validation.investments}
            onInvestmentsChange={(investments) =>
              setState((prev) => ({ ...prev, investments }))
            }
            onWorkingCapitalChange={(initialWorkingCapital, returnWorkingCapital) =>
              setState((prev) => ({
                ...prev,
                general: {
                  ...prev.general,
                  initialWorkingCapital,
                  returnWorkingCapital,
                },
              }))
            }
          />
        )}

        {activeStep === 4 && (
          <OpexStep
            opex={state.opex}
            duration={state.general.duration}
            baseYear={state.general.baseYear}
            errors={validation.opex}
            enableRevenueSharing={Boolean(state.general.enableRevenueSharing)}
            revenueSharingRate={state.general.revenueSharingRate ?? 0}
            revenueSharingError={validation.general.revenueSharingRate}
            revenueSharingYearly={result.cashFlows.slice(1).map((cf) => cf.revenueSharing)}
            grossRevenueYearly={result.cashFlows.slice(1).map((cf) => cf.totalRevenue)}
            onChange={(opex) => setState((prev) => ({ ...prev, opex }))}
            onRevenueSharingChange={(enableRevenueSharing, revenueSharingRate) =>
              setState((prev) => ({
                ...prev,
                general: {
                  ...prev.general,
                  enableRevenueSharing,
                  revenueSharingRate,
                },
              }))
            }
          />
        )}

        {activeStep === 5 && (
          <ResultsAnalysisStep
            state={state}
            result={result}
            isDark={isDark}
            onNavigateStep={(step) => setActiveStep(step)}
          />
        )}

        {/* Step Navigation Footer */}
        <div className="flex items-center justify-between pt-2">
          <button
            type="button"
            disabled={activeStep === 1}
            onClick={() => setActiveStep((prev) => Math.max(1, prev - 1))}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 min-h-[44px] rounded-xl border border-black/[0.06] dark:border-white/[0.1] bg-white dark:bg-[#1C1C1E] text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#2C2C2E] shadow-[0_1px_4px_rgba(0,0,0,0.04)] disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" aria-hidden="true" />
            <span>Langkah Sebelumnya</span>
          </button>

          {activeStep < 5 ? (
            <button
              type="button"
              onClick={() => setActiveStep((prev) => Math.min(5, prev + 1))}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 min-h-[44px] rounded-xl bg-[#007AFF] text-white text-sm font-semibold hover:bg-[#0062CC] shadow-[0_2px_8px_rgba(0,122,255,0.25)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>Lanjut: {STEPS[activeStep]?.title}</span>
              <ChevronRight className="w-4 h-4" aria-hidden="true" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setActiveStep(1)}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 min-h-[44px] rounded-xl border border-black/[0.06] dark:border-white/[0.1] bg-white dark:bg-[#1C1C1E] text-sm font-medium text-[#007AFF] dark:text-[#0A84FF] hover:bg-slate-50 dark:hover:bg-[#2C2C2E] shadow-[0_1px_4px_rgba(0,0,0,0.04)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>Ubah Parameter dari Awal</span>
            </button>
          )}
        </div>
      </main>

      {/* Print-only executive report */}
      <PrintReport state={state} result={result} />

      {/* Multi-Project Manager & Comparison Modal */}
      <ProjectManagerModal
        isOpen={isProjectsModalOpen}
        isDark={isDark}
        projects={workspace.projects}
        activeProjectId={activeProject.id}
        onClose={() => setIsProjectsModalOpen(false)}
        onSelectProject={(id) => {
          setWorkspace((prev) => ({ ...prev, activeProjectId: id }));
          setConfirmReset(false);
        }}
        onCreateBlankProject={() => handleCreateProject(createEmptyProjectState())}
        onCreateAlternativeSample={() =>
          handleCreateProject(createAlternativeSampleProjectState())
        }
        onDuplicateProject={handleDuplicateProject}
        onDeleteProject={handleDeleteProject}
      />

      {/* Optional AI Document Import Modal */}
      <AiDocumentImportModal
        isOpen={isAiImportOpen}
        onClose={() => setIsAiImportOpen(false)}
        onApplyToCurrentProject={(importedState) => {
          setState(normalizeProjectState(importedState));
          setActiveStep(1);
          setConfirmReset(false);
        }}
        onCreateNewProject={(importedState) => {
          handleCreateProject(normalizeProjectState(importedState));
        }}
      />
    </div>
  );
}
